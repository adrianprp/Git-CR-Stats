'use strict';

import { GitLab } from './gitLabClass.js';
import { ChartGenerator } from './chartScript.js';
import { Mailer } from './mailerScript.js';

import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc.js';
import timezone from 'dayjs/plugin/timezone.js';
import businessTime from 'dayjs-business-time';
import isBetween from 'dayjs/plugin/isBetween.js';
import minMax from 'dayjs/plugin/minMax.js'


import { bizConfigByZone, defaultBizTime, authorTimezones } from './dayjsConfig.js';

dayjs.extend(utc);
dayjs.extend(timezone);
dayjs.extend(businessTime);
dayjs.extend(isBetween);
dayjs.extend(minMax)

const params = {
  token:            process.env.GITLAB_TOKEN,
  url:              process.env.GITLAB_URL,
  project_ids:      process.env.PROJECT_IDS,
  eligible_authors: process.env.ELIGIBLE_AUTHORS,
  email_list:       process.env.EMAIL_LIST,
  cc_list:          process.env.CC_LIST,
  email_sender:     process.env.EMAIL_SENDER,
  req_approvals:    process.env.REQ_APPS
};

const PROJECT_IDS     = params.project_ids.split(',');
const eligibleAuthors = params.eligible_authors.split(',');
const emailList       = params.email_list.split(',');
const ccList          = params.cc_list.split(',');
const REQUIRED_APPROVALS = Number(process.env.REQ_APPS) || 2;

// Weekly Span of time
const startDate = dayjs().startOf('isoWeek').subtract(1, 'week').add(8, 'hour');
const endDate = dayjs().startOf('isoWeek').subtract(1, 'week').add(4, 'day').add(20, 'hour');

// Year to start of month
const startOfYearDate       = dayjs().startOf('year').add(8, 'hour');
const startDateCurrentMonth = dayjs().startOf('month').add(8, 'hour');

const presentDate  = dayjs();

const RequestHeaders = {
  Accept: 'application/json',
  Authorization: `Bearer ${params.token}`,
};

const yearToDateMergeRequests = [];
const disscusionsPromises = [];

let currentWeekMrs = [];
let yearToDateMrs = [];
let approvals;
let comments;
let averageYearToDate;
let deltaAverageTime;
let reviewerResponseTimes;
let averageFeedbackTime;
let codeReview;
let notes;

const gitLab = new GitLab(params.url, RequestHeaders);

// Fetch MRs year-to-date
PROJECT_IDS.forEach(id =>
  yearToDateMergeRequests.push(
    gitLab.getMergeRequests(id, startOfYearDate, presentDate, true)
  )
);

Promise.all(yearToDateMergeRequests)
  .then(mergeRequests => {
    yearToDateMrs = formatMergeRequests(mergeRequests, true);

    // Average Year to Date
    averageYearToDate = formatTime(calcAverageTime(yearToDateMrs));

    const yearToStartOfMonthMrs = yearToDateMrs.filter(mr => {
      const createdDate = dayjs(mr.createdAt);
      return createdDate.month() !== startDateCurrentMonth.month();
    });

    // Delta Average
    // IF the diferrence is negative, means we improved (year to date < year to month) | D < 0 means better performance :D
    deltaAverageTime = formatTime(calcAverageTime(yearToDateMrs) - calcAverageTime(yearToStartOfMonthMrs));
    currentWeekMrs = yearToDateMrs.filter(mr => {
      const createdDate = dayjs(mr.createdAt);
      return createdDate.isBetween(startDate, endDate);
    });

    // Average Feekback Time
    averageFeedbackTime = formatTime(calcAverageFeedbackTime(formatFeedbackTimeMrs(currentWeekMrs)));
  // //Reviewer Response Time 
    reviewerResponseTimes = calculateReviewerResponseTime(currentWeekMrs, eligibleAuthors);
    // Set notes. 
    notes = currentWeekMrs.map(mr => mr.mrNotes);
    // Set approvals
    approvals = setApprovals(notes);

    currentWeekMrs.forEach(mr =>
      disscusionsPromises.push(gitLab.getDiscussions(mr.projectId, mr.id))
    );
    return Promise.all(disscusionsPromises);
  })
  .then(disscusions => {
   // Set comments
    comments = setComments(disscusions);

    codeReview = {
      period: `${dayjs(startDate).format('dddd, MMMM D')} - ${dayjs(endDate).format('dddd, MMMM D')}`,
      averageTimeYearToDate: averageYearToDate,
      deltaAverageTimeThisMonth: deltaAverageTime,
      averageFeedbackTime: averageFeedbackTime,
      reviewerResponseTimes,
      comments,
      approvals
    };

    console.log(codeReview);
    console.log(codeReview.reviewerResponseTimes);

    const authors = eligibleAuthors.map(author => author.split(' ')[0]);
    authors.forEach(author => {
      if (!codeReview.comments[author]) codeReview.comments[author] = { count: 0 };
      if (!codeReview.approvals[author]) codeReview.approvals[author] = { count: 0 };
    });
    //Create the Graphs
    new ChartGenerator(codeReview.comments, 'Comments').createChart();
    new ChartGenerator(codeReview.approvals, 'Approvals').createChart();

    new Mailer().sendMail(
      params.email_sender,
      emailList,
      ccList,
      `Code Review Status for the Week: ${dayjs(startDate).format('dddd, MMMM D')} - ${dayjs(endDate).format('dddd, MMMM D')}`,
      createHtmlContent(codeReview),
      [
        { filename: 'Approvals.png', path: './Approvals.png', cid: 'approvalsGraph' },
        { filename: 'Comments.png', path: './Comments.png', cid: 'commentsGraph' }
      ]
    );
  });

const formatMergeRequests = (mergeRequests, expandNotes) =>
  mergeRequests
    .flat(2)
    .map(mr => {

      const approvalTimestamp = getApprovalTimestamp(mr.notes);
      const endTs = approvalTimestamp ?? mr.merged_at;

      const tz = authorTimezones[mr.author.name] || 'UTC';
      const timeSpentInCodeReview = calcTimeDifference(mr.created_at, endTs, tz);
     
      const base = {
        id: mr.iid,
        projectId: mr.project_id,
        author: mr.author.name,
        timeInCodeReview: formatTime(timeSpentInCodeReview),
        createdAt: mr.created_at,
        approvalTimestamp,
        mergedAt: mr.merged_at
      };

      return expandNotes ? { ...base, mrNotes: mr.notes } : base;
  });

const getApprovalTimestamp = notes => {
  if (!Array.isArray(notes)) return null;
  let approvalCount = 0;
  for (let note of notes) {
    if (note.body.includes('approved this merge request')) {
      approvalCount++;
      if (approvalCount >= REQUIRED_APPROVALS) return note.created_at;
    }
  }
  return null;
};
  

const formatFeedbackTimeMrs = mergeRequests =>
  mergeRequests.map(mr => {
    const validNotes = mr.mrNotes
      .filter(note => isValidReviewerFeedback(note, mr))
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
    const firstValidNote = validNotes[0];
    return firstValidNote
      ? calcTimeDifference(mr.createdAt, firstValidNote.created_at, authorTimezones[firstValidNote.author.name] || 'UTC')
      : null;
  });

const calculateReviewerResponseTime = (mergeRequests, reviewers) => {
  const responseData = reviewers.reduce((acc, reviewer) => {
    const totalReviews = mergeRequests.filter(mr => mr.author !== reviewer).length;
    acc[reviewer] = { times: [], total: totalReviews, interacted: 0, average: 0 };
    return acc;
  }, {});

  mergeRequests.forEach(mr => {
    reviewers.forEach(reviewer => {
      const reviewerNotes = mr.mrNotes
        .filter(note => isValidReviewerFeedback(note, mr) && note.author.name === reviewer)
        .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      if (reviewerNotes.length > 0) {
        const firstReviewerNote = reviewerNotes[0];
        const responseTime = calcTimeDifference(mr.createdAt, firstReviewerNote.created_at, authorTimezones[reviewer] || 'UTC');

        responseData[reviewer].times.push(responseTime);
      } else {
        responseData[reviewer].times.push(null);
      }
    });
  });

  Object.keys(responseData).forEach(reviewer => {
    const validTimes = responseData[reviewer].times.filter(time => time !== null);
    responseData[reviewer].average = validTimes.length > 0 ? formatTime(calcAverageFeedbackTime(validTimes)) : 0;
    responseData[reviewer].interacted = validTimes.length;
    });
  return responseData;
};
  
  
const calcAverageTime = listOfMrs => {
  let notYetMerged = 0;
  const totalTime = listOfMrs.reduce((acc, curr) => {
    if (curr.timeInCodeReview === 'Not yet merged') {
      notYetMerged++;
      return acc;
    }
    return acc + calcTimeDifference(curr.createdAt, curr.approvalTimestamp ?? curr.mergedAt, authorTimezones[curr.author] || 'UTC'
    );
  }, 0);

  return totalTime / (listOfMrs.length - notYetMerged);
};

const calcAverageFeedbackTime = feedbackTimes => {
  const validTimes = feedbackTimes.filter(time => time !== null);
  const totalFeedbackTime = validTimes.reduce((acc, curr) => acc + curr, 0);
  return validTimes.length > 0 ? totalFeedbackTime / validTimes.length : 0;
};

const setApprovals = (notes) => {
  let approvals = [];

  approvals = notes.flat(2)
      .filter(note => note.body == 'approved this merge request' && eligibleAuthors.includes(note.author.name))
      .map(note => { 
        return  { name: note.author.name, id: note.author.id }
      });

  return countAndFormat(approvals)
 }

  const setComments = (disscusions) => {
    let comments = [];
    comments =  disscusions
      .flat(2)
      .map(disscusions => disscusions.notes)
      .flat(2)
      .filter(disscusion => isActualComment(disscusion) && eligibleAuthors.includes(disscusion.author.name))
      .map(disscusion => {
        return { name:disscusion.author.name, id: disscusion.author.id, body: disscusion.body }
        });

    return countAndFormat(comments);
  }  

 // ------ Helper Functions ------ 
  const countAndFormat = (array) => {
    return array.reduce((acc, curr) => {
      const { id, name } = curr;
      const key = name.split(" ")[0];
      if (key in acc) {
        acc[key].count += 1;
      } else {
        acc[key] = { id, count: 1 };
      }
      return acc;
    }, {});
  }
  
  const calcTimeDifference = (createdAt, mergedAt, tz) => {
    if (!mergedAt) return null;
    
    const BUSINESS_MINUTES_PER_DAY = 8 * 60;

    const cfg = bizConfigByZone[tz] || {};
    if (cfg.holidays)     dayjs.setHolidays(cfg.holidays);
    if (cfg.workingHours) dayjs.setBusinessTime(cfg.workingHours);


    const startDate = dayjs.utc(createdAt).tz(tz);
    const endDate   = dayjs.utc(mergedAt).tz(tz);


    let totalMinutes = 0;
    let cursor = startDate.startOf('day');
    const lastDay = endDate.startOf('day');

    while (cursor.isSameOrBefore(lastDay)) {

      const dayStart = cursor.clone();
      const dayEnd   = cursor.clone().endOf('day');


      const sliceStart = dayjs.max(dayStart, startDate);
      const sliceEnd   = dayjs.min(dayEnd,   endDate);

      if (sliceEnd.isAfter(sliceStart)) {
        const dayMins = sliceStart.businessMinutesDiff(sliceEnd);

        totalMinutes += Math.min(dayMins, BUSINESS_MINUTES_PER_DAY);
      }

      cursor = cursor.add(1, 'day');
    }

    dayjs.setBusinessTime(defaultBizTime);

    const ms = totalMinutes * 60 * 1000;

    return ms;
  }

  
  const formatTime = milliseconds => {
    // 1 day = 8 business-hours.
    if (milliseconds == null) return 'Not yet merged';
    const totalMinutes = Math.floor(milliseconds / 60000);
    const totalHours   = Math.floor(totalMinutes / 60);
    const days         = Math.floor(totalHours / 8);
    const hours        = totalHours % 8;
    const mins         = totalMinutes % 60;
    return { days, hours, mins, milliseconds };
  };
  

  const isActualComment = (note) => {
    // Check if the note is not a system-generated note
    if (note.system) {
      return false;
    }

    // Check if the discussion type is valid or null
    const isValidType = note.type === null ||
                        note.type === "Discussion" ||
                        note.type === "DiffNote" ||
                        note.type === "DiscussionNote";

    if (!isValidType) {
      return false;
    }

    // Check if the comment is meaningful
    const minLength = 10;
    const isValidLength = note.body.trim().length >= minLength;
    return isValidLength;
  };

 const isValidReviewerFeedback = (note, mr) =>
    // A valid note for feedback time, is a note created by another team member, non system, unless is the one about approving a MR.
    (!note.system && note.author.name !== mr.author) ||
    (note.author.name !== mr.author &&
    (note.body.includes('approved this merge request') || note.body.includes('unapproved this merge request')));

  const createHtmlContent = (codeReview) => {
    // Helper function to format time object
    const formatTime = (time) => {
      return `${time.days || 0} days, ${time.hours || 0} hours, and ${time.mins || 0} minutes`;
    };
  
    // Generate individual reviewer table rows
    const reviewerRows = Object.keys(codeReview.reviewerResponseTimes).map(reviewer => {
      const data = codeReview.reviewerResponseTimes[reviewer];
      const averageTime = formatTime(data.average);
      return `
        <tr>
          <td style="padding: 8px; border: 1px solid #ddd;">${reviewer}</td>
          <td style="padding: 8px; border: 1px solid #ddd;">${data.interacted} out of ${data.total}</td>
          <td style="padding: 8px; border: 1px solid #ddd;">${averageTime}</td>
        </tr>
      `;
    }).join('');
  
    return `
      <div style="font-family: Arial, sans-serif; font-size: 18px; max-width: 800px; margin: 20px auto; padding: 20px;">
        <h1 style="text-align: center; color: #23b04e;">Code Review Stats</h1>
        <p>
          Hello team,<br>
          As part of our ongoing efforts to improve ourselves, let's review together some key metrics related to our code review activities.
        </p>
        
        <p style="color: #444;">Period: <span style="color: #23b04e;">${codeReview.period}</span></p>       
  
        <h3>Overall team statistics.</h3>
        <p>The following metrics reflect the overall team code review performance:</p>
  
        <p>
          <strong>Average Time to Review (Year to Date)</strong> indicates the general trend over the year for how long a Merge Request (MR) spends in code review before being merged. 
          <br> 
          As of this period, an MR spends an average of <strong style="${codeReview.averageTimeYearToDate.milliseconds > 86400000 ? 'color: #b02323' : 'color: #23b04e'}">${codeReview.averageTimeYearToDate.days} business day${codeReview.averageTimeYearToDate.days > 1 ? 's' : ''}, ${codeReview.averageTimeYearToDate.hours} hours, and ${codeReview.averageTimeYearToDate.mins} minutes</strong> in code review. 
          <br>
          Our target is having an Average Time to Review of less than 1 day. 
        </p>
  
        <p>
          <strong>Delta Average Time (Current Month)</strong> shows how this specific month compared to the year's average. 
          <br>
          The current difference for this month is <strong style="${codeReview.deltaAverageTimeThisMonth.hours < 0 || codeReview.deltaAverageTimeThisMonth.mins < 0 ? 'color: #23b04e' : 'color: #b02323'}">${codeReview.deltaAverageTimeThisMonth.days !== 0 ? codeReview.deltaAverageTimeThisMonth.days + ' days ' : ''} ${codeReview.deltaAverageTimeThisMonth.hours !== 0 ? codeReview.deltaAverageTimeThisMonth.hours + ' hours ' : ''} ${codeReview.deltaAverageTimeThisMonth.mins} minutes</strong>. 
          <br>
        </p>
  
        <p>
          The <strong>Average Feedback Time (This Week)</strong> represents the average duration it takes for the team to first interact with a fresh MR.
          <br>
          Currently, the time stands at <strong style="${codeReview.averageFeedbackTime.milliseconds > 25200000 ? 'color: #b02323' : 'color: #23b04e'}">${codeReview.averageFeedbackTime.days || 0} days, ${codeReview.averageFeedbackTime.hours || 0} hours, and ${codeReview.averageFeedbackTime.mins || 0} minutes</strong>.
          <br>
          Our target is having an Average Feedback Time of less than 7 hours. 
        </p>
        
        <h3>Graphical Overview. Individual Metrics.</h3>
        <p>
          The graphs below offer a visual overview of each team member's contributions, measured by their number of approvals and comments.
          <br>
          Keep in mind that this data is best understood when viewed as a team effort. 
          <br>
          The ultimate goal is to have everyone to be equally involved.
        </p>
  
        <br>

        <h3>Individual Reviewer Metrics</h3>
        <table style="width: 100%; border-collapse: collapse; margin-top: 20px;">
          <thead>
            <tr style="background-color: #f2f2f2;">
              <th style="padding: 8px; border: 1px solid #ddd;">Reviewer</th>
              <th style="padding: 8px; border: 1px solid #ddd;">Number of Interacted MRs</th>
              <th style="padding: 8px; border: 1px solid #ddd;">Average Response Time</th>
            </tr>
          </thead>
          <tbody>
            ${reviewerRows}
          </tbody>
        </table>
        
        <br>

        <div style="display: flex; justify-content: center; flex-direction: column;">
          <img src="cid:commentsGraph" alt="Comments Graph" style="max-width: 40%; border: 1px solid #ddd; border-radius: 8px;">
          <hr>
          <img src="cid:approvalsGraph" alt="Approvals Graph" style="max-width: 40%; border: 1px solid #ddd; border-radius: 8px;">
        </div>
        
  
      </div>
    `;
  };
  