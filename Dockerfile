FROM node:20-bullseye-slim

ARG GITLAB_TOKEN
ARG GITLAB_URL
ARG JIRA_DOMAIN
ARG JIRA_EMAIL
ARG JIRA_TOKEN
ARG JIRA_PROJECT_KEY

WORKDIR /app

COPY package*.json ./

RUN apt-get update && apt-get install -y \
  build-essential \
  libcairo2-dev \
  libpango1.0-dev \
  libjpeg-dev \
  libgif-dev \
  librsvg2-dev

RUN npm install --force

COPY . .

ENV GITLAB_TOKEN=${GITLAB_TOKEN} GITLAB_URL=${GITLAB_URL} PROJECT_IDS="1960" EMAIL_SENDER="" ELIGIBLE_AUTHORS="Adrian" CC_LIST="" EMAIL_LIST="" REQ_APPS="1"

RUN node gitLabScript.js

ENV JIRA_DOMAIN=${JIRA_DOMAIN} JIRA_EMAIL=${JIRA_EMAIL} JIRA_TOKEN=${JIRA_TOKEN} JIRA_PROJECT_KEY=${JIRA_PROJECT_KEY}

RUN node jiraScript.js