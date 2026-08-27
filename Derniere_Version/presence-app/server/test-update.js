const apiUrl = 'http://localhost:3001/api/events/ev_1783378684262_3316_0_u_admin_1782073442258';

const payload = {
  "id": "ev_1783378684262_3316_0_u_admin_1782073442258",
  "date": "2026-07-07",
  "startTime": "00:57",
  "endTime": "01:57",
  "type": "Course",
  "scope": "club",
  "recurrence": "none",
  "is_canceled": 0,
  "creatorId": "003",
  "visibilityType": "club",
  "effortDuration": 40
};

fetch(apiUrl, {
  method: 'PUT',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(payload)
})
.then(res => res.text())
.then(console.log)
.catch(console.error);
