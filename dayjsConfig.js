import dayjs from 'dayjs';
import businessTime from 'dayjs-business-time';

dayjs.extend(businessTime);

// per-zone business-time + holiday config
export const bizConfigByZone = {
  'Europe/Bucharest': {
    holidays: [

    ],
    workingHours: {
      sunday:    null,
      monday:    [{ start: '08:00:00', end: '18:15:00' }],
      tuesday:   [{ start: '08:00:00', end: '18:15:00' }],
      wednesday: [{ start: '08:00:00', end: '18:15:00' }],
      thursday:  [{ start: '08:00:00', end: '18:15:00' }],
      friday:    [{ start: '08:00:00', end: '18:15:00' }],
      saturday:  null,
    },
  },

  'Europe/Kyiv': {
    holidays: [

    ],
    workingHours: {
      sunday:    null,
      monday:    [{ start: '08:00:00', end: '18:15:00' }],
      tuesday:   [{ start: '08:00:00', end: '18:15:00' }],
      wednesday: [{ start: '08:00:00', end: '18:15:00' }],
      thursday:  [{ start: '08:00:00', end: '18:15:00' }],
      friday:    [{ start: '08:00:00', end: '18:15:00' }],
      saturday:  null,
    },
  },

  'Europe/Zagreb': {

    holidays: [
 
    ],
    workingHours: {
      sunday:    null,
      monday:    [{ start: '09:00:00', end: '17:00:00' }],
      tuesday:   [{ start: '09:00:00', end: '17:00:00' }],
      wednesday: [{ start: '09:00:00', end: '17:00:00' }],
      thursday:  [{ start: '09:00:00', end: '17:00:00' }],
      friday:    [{ start: '09:00:00', end: '17:00:00' }],
      saturday:  null,
    },
  },

  'Asia/Bangkok': {
    holidays: [

    ],
    workingHours: {
      sunday:    null,
      monday:    [{ start: '08:00:00', end: '18:15:00' }],
      tuesday:   [{ start: '08:00:00', end: '18:15:00' }],
      wednesday: [{ start: '08:00:00', end: '18:15:00' }],
      thursday:  [{ start: '08:00:00', end: '18:15:00' }],
      friday:    [{ start: '08:00:00', end: '18:15:00' }],
      saturday:  null,
    },
  },

  'Asia/Shanghai': {
    holidays: [

    ],
    workingHours: {
      sunday:    null,
      monday:    [{ start: '12:00:00', end: '20:15:00' }],
      tuesday:   [{ start: '12:00:00', end: '20:15:00' }],
      wednesday: [{ start: '12:00:00', end: '20:15:00' }],
      thursday:  [{ start: '12:00:00', end: '20:15:00' }],
      friday:    [{ start: '12:00:00', end: '20:15:00' }],
      saturday:  null,
    },
  },
};

/*  
'': 'Europe/Bucharest', 
'':'Europe/Kyiv',
'':'Europe/Zagreb',
'': 'Asia/Bangkok',
'': 'Asia/Shanghai',
*/


export const authorTimezones = {
	'Adrian Pripon': 'Europe/Bucharest',
	'Raul Vasile': 'Europe/Bucharest',
	'Alexandra Codita': 'Europe/Bucharest', 
	'Mariana Gheorghe': 'Europe/Bucharest', 
	'Gabriela Trifu': 'Europe/Bucharest', 
	'Bogdan Deaconescu': 'Europe/Bucharest', 
	'Stefan Vlad': 'Europe/Bucharest', 
	'Catalin Moraru': 'Europe/Bucharest', 
	'Dragos Bodea': 'Europe/Bucharest', 
	'Silviu Paunel': 'Europe/Bucharest', 
	'Catalin Poclid': 'Europe/Bucharest',
	'Maria Bumbar': 'Europe/Bucharest',
	'Mihai Balan': 'Europe/Bucharest',
	'Cristian Ungureanu': 'Europe/Bucharest',
	'Daniel Manciu': 'Europe/Bucharest',
	'Ion Stan': 'Europe/Bucharest',
	'Sebastian Strulea': 'Europe/Bucharest',
	'Stefan Dobre': 'Europe/Bucharest',
	'Iulian Istratescu': 'Europe/Bucharest', 
	// Ucraine
	'Viktoriia Chobit':'Europe/Kyiv',
	'Oleh Chepak':'Europe/Kyiv',
	'Olha Kovalisko':'Europe/Kyiv',
	'Liubomyr Mudryi':'Europe/Kyiv',
	'Natalya Anisimova':'Europe/Kyiv',
	'Olena Pauk':'Europe/Kyiv',
	'Serhii Hrydovyi':'Europe/Kyiv',
	'Valentyn Vovk':'Europe/Kyiv',
	'Pavlo Kokhan':'Europe/Kyiv',
	'Lina Gaga':'Europe/Kyiv',
	'Nataliya Anisimova':'Europe/Kyiv',
	//Croatia
	'Kristian Hanzic':'Europe/Zagreb',
	'Filip Dujam':'Europe/Zagreb',
	'Mario Galovic':'Europe/Zagreb',
	'Marko Uremovic':'Europe/Zagreb',
	'Renato Maretic':'Europe/Zagreb',
	// Thailand
	'Micro Skulphan': 'Asia/Bangkok',
	'Noon Mahawan': 'Asia/Bangkok',
	'Supawadee Pengchan': 'Asia/Bangkok',
	'Jason Chee': 'Asia/Bangkok',
	'Kong Paingjai': 'Asia/Bangkok',
	'Goe Suta': 'Asia/Bangkok',
	// China
	'Roller Yang': 'Asia/Shanghai',
	'Mason Zhou': 'Asia/Shanghai',
	'Grace Zhang': 'Asia/Shanghai',
	'Atom Liu': 'Asia/Shanghai',
	'Steven Li': 'Asia/Shanghai',
	'Helen Liu': 'Asia/Shanghai',
	'Daria Lan': 'Asia/Shanghai',
	'Sandy Xu': 'Asia/Shanghai',
};

// copy of the “no-config” default
export const defaultBizTime = dayjs.getBusinessTime();
