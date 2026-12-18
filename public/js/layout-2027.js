// The 2027 starting layout (docs/blueprint/11-seed-2027-layout.md).
// Pure data so next year's coordinator can copy and edit it. Times carry their
// Pacific offset (PDT -07:00 in April, PST -08:00 in February).

export const SEASON = { year: 2027, eventDay: '2027-04-18', timezone: 'America/Los_Angeles' };

export const AREAS = [
  { id: 'front', name: 'Front Yard', color: 'yellow', sort: 1 },
  { id: 'back', name: 'Backyard', color: 'green', sort: 2 },
  { id: 'ashbury', name: 'Ashbury', color: 'blue', sort: 3 },
  { id: 'general', name: 'General', color: 'purple', sort: 4 },
];

export const SHIFTS = [
  { code: 'A', type: 'setup', label: 'Friday setup', start: '2027-04-16T17:00:00-07:00', end: '2027-04-16T21:00:00-07:00' },
  { code: 'B', type: 'setup', label: 'Saturday setup, morning', start: '2027-04-17T09:00:00-07:00', end: '2027-04-17T12:00:00-07:00' },
  { code: 'C', type: 'setup', label: 'Saturday setup, afternoon', start: '2027-04-17T13:00:00-07:00', end: '2027-04-17T16:00:00-07:00' },
  { code: 'D', type: 'setup', label: 'Sunday setup', start: '2027-04-18T07:00:00-07:00', end: '2027-04-18T10:00:00-07:00' },
  { code: 'E', type: 'event', label: 'School, morning session', start: '2027-04-18T09:30:00-07:00', end: '2027-04-18T12:30:00-07:00' },
  { code: 'F', type: 'event', label: 'Ashbury, morning', start: '2027-04-18T10:00:00-07:00', end: '2027-04-18T13:00:00-07:00' },
  { code: 'G', type: 'event', label: 'School, afternoon sessions', start: '2027-04-18T12:30:00-07:00', end: '2027-04-18T15:30:00-07:00' },
  { code: 'H', type: 'event', label: 'Ashbury, afternoon', start: '2027-04-18T13:00:00-07:00', end: '2027-04-18T16:00:00-07:00' },
  { code: 'I', type: 'cleanup', label: 'Sunday cleanup', start: '2027-04-18T15:30:00-07:00', end: '2027-04-18T18:30:00-07:00' },
  { code: 'J', type: 'cleanup', label: 'Monday cleanup: shed and put-away', start: '2027-04-19T10:00:00-07:00', end: '2027-04-19T13:00:00-07:00' },
  { code: 'K', type: 'cleanup', label: 'Monday cleanup: school reset', start: '2027-04-19T11:00:00-07:00', end: '2027-04-19T14:00:00-07:00' },
  { code: 'T', type: 'extra', label: 'Test day', start: '2027-02-20T10:00:00-08:00', end: '2027-02-20T14:00:00-08:00' },
  { code: 'M', type: 'extra', label: 'Make clean mud at home', start: '2027-04-05T09:00:00-07:00', end: '2027-04-11T17:00:00-07:00', flexible: true },
];

// slots: { shiftCode: count }. icon: shown on the station header and on cards.
export const STATIONS = [
  { area: 'front', name: 'Check-in Table Lead', icon: '📋', slots: { E: 1, G: 1 } },
  { area: 'front', name: 'Check-in Table / Front Gate', icon: '🚪', slots: { E: 1, G: 1 } },
  { area: 'front', name: 'Front Yard Floater', icon: '🎈', slots: { E: 2, G: 2 } },
  { area: 'front', name: 'Break Floater (front and back)', icon: '☕', slots: { E: 1, G: 1 } },
  { area: 'front', name: 'Dino Splash', icon: '🦕', slots: { E: 1, G: 1 } },
  { area: 'front', name: "House of 'Fetti", icon: '🎉', slots: { E: 1, G: 1 }, description: 'Ear muffs at the station.' },
  { area: 'front', name: 'Human Spin Art', icon: '🌀', slots: { E: 1, G: 1 }, minPeople: 2 },
  { area: 'front', name: 'Swing Art', icon: '🎠', slots: { E: 1, G: 1 }, minPeople: 2 },
  { area: 'front', name: 'Spin and Swing Art Assistant', icon: '🤝', slots: { G: 1 } },
  { area: 'front', name: 'Slide Painting', icon: '🛝', slots: { E: 1, G: 1 }, minPeople: 2, slotNote: 'Taller person: reloads paint trays' },
  { area: 'front', name: 'Volcano Zone', icon: '🌋', slots: { E: 1, G: 1 }, minPeople: 2 },
  { area: 'back', name: 'Back Gate Monitor', icon: '🚧', slots: { E: 1, G: 1 } },
  { area: 'back', name: 'Backyard Floater', icon: '🎈', slots: { E: 2, G: 2 } },
  { area: 'back', name: 'Crave the Shave', icon: '🧴', slots: { E: 1, G: 1 } },
  { area: 'back', name: 'MAD Kitchen', icon: '🍳', slots: { E: 2, G: 2 }, minPeople: 2 },
  { area: 'back', name: 'Paint Catapults (Backyard)', icon: '☄️', slots: { E: 1, G: 1 } },
  { area: 'back', name: 'Paint Drums / Sound', icon: '🥁', slots: { E: 1, G: 1 } },
  { area: 'ashbury', name: 'Ashbury Floater', icon: '🎈', slots: { F: 2, H: 2 } },
  { area: 'ashbury', name: 'Break Floater (Ashbury)', icon: '☕', slots: { F: 1, H: 1 } },
  { area: 'ashbury', name: 'Car Drawing / Car Slide', icon: '🚗', slots: { F: 1, H: 1 } },
  { area: 'ashbury', name: 'Info Table', icon: 'ℹ️', slots: { F: 1, H: 1 } },
  { area: 'ashbury', name: 'Merch', icon: '👕', slots: { F: 1, H: 1 } },
  { area: 'ashbury', name: 'Paint Catapults (Ashbury)', icon: '☄️', slots: { F: 1, H: 1 } },
  { area: 'ashbury', name: 'Quest for Mess', icon: '🗺️', slots: { F: 2, H: 2 }, minPeople: 2 },
  { area: 'ashbury', name: 'Sock Drop', icon: '🧦', slots: { F: 1, H: 1 } },
  { area: 'ashbury', name: 'Tie-Dye', icon: '🌈', slots: { F: 1, H: 1 }, adminOnly: true, description: 'Tie-Dye family job. Coordinator assigns.' },
  { area: 'general', name: 'Setup crew', icon: '🧰', slots: { A: 13, B: 16, C: 18, D: 12 } },
  { area: 'general', name: 'Cleanup crew', icon: '🧽', slots: { I: 12, J: 13, K: 6 } },
  { area: 'general', name: 'Test day crew', icon: '🧪', slots: { T: 10 } },
  { area: 'general', name: 'Clean mud makers', icon: '🪣', slots: { M: 4 }, description: 'At home, any time that week.' },
];
