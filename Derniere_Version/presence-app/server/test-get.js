import fs from 'fs';
fetch('http://localhost:3001/api/data')
  .then(res => res.json())
  .then(data => {
    const ev = data.data.events.find(e => e.id === "ev_1783378684262_3316_0_u_admin_1782073442258");
    console.log("Event effortDuration:", ev?.effortDuration);
  });
