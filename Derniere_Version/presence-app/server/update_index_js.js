import { promises as fs } from 'fs';

async function update() {
  const file = '/Users/kaelig/Documents/Code/Presence/1/server/index.js';
  let content = await fs.readFile(file, 'utf8');

  // Add fields to GET endpoint mapping
  content = content.replace(
    /videoCategory: e\.video_category \|\| undefined,/g,
    `videoCategory: e.video_category || undefined,
        videoVisibilityType: e.video_visibility_type || undefined,
        videoTeamId: e.video_team_id || undefined,
        videoUserIds: e.video_user_ids ? JSON.parse(e.video_user_ids) : undefined,`
  );

  // Add fields to POST /api/events extraction
  content = content.replace(
    /const \{ id, date, dateEnd, startTime, endTime, type, description, categorie, lieu, id_equipe_convié, recurrence, recurrenceCount, recurrenceEndDate, commentaire, videoLink, videoCategory, nb_matchs, matchsDurationSum, scope, team_id, is_canceled, creatorId, visibilityType, visibilityUserIds, seriesId, effortDuration \} = req\.body;/g,
    `const { id, date, dateEnd, startTime, endTime, type, description, categorie, lieu, id_equipe_convié, recurrence, recurrenceCount, recurrenceEndDate, commentaire, videoLink, videoCategory, videoVisibilityType, videoTeamId, videoUserIds, nb_matchs, matchsDurationSum, scope, team_id, is_canceled, creatorId, visibilityType, visibilityUserIds, seriesId, effortDuration } = req.body;`
  );

  // Add fields to POST /api/events INSERT query
  content = content.replace(
    /INSERT INTO events \(id, date, date_end, start_time, end_time, type, description, categorie, lieu, id_equipe_convie, recurrence, recurrence_count, recurrence_end_date, commentaire, video_link, video_category, nb_matchs, matchs_duration_sum, scope, team_id, is_canceled, creator_id, visibility_type, visibility_user_ids, series_id, effort_duration\)/g,
    `INSERT INTO events (id, date, date_end, start_time, end_time, type, description, categorie, lieu, id_equipe_convie, recurrence, recurrence_count, recurrence_end_date, commentaire, video_link, video_category, video_visibility_type, video_team_id, video_user_ids, nb_matchs, matchs_duration_sum, scope, team_id, is_canceled, creator_id, visibility_type, visibility_user_ids, series_id, effort_duration)`
  );
  content = content.replace(
    /VALUES \(\?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?, \?\)/g,
    `VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  // Add to the params array for POST /api/events (this is tricky to replace via regex easily, let's just find the exact block)
  content = content.replace(
    /videoLink \|\| null,\n\s*videoCategory \|\| null,\n\s*nb_matchs \|\| null,\n\s*matchsDurationSum \|\| null,/g,
    `videoLink || null,
      videoCategory || null,
      videoVisibilityType || null,
      videoTeamId || null,
      videoUserIds ? JSON.stringify(videoUserIds) : null,
      nb_matchs || null,
      matchsDurationSum || null,`
  );

  // Add to PUT /api/events/:id extraction
  content = content.replace(
    /const \{ date, dateEnd, startTime, endTime, type, description, categorie, lieu, id_equipe_convié, recurrence, recurrenceCount, recurrenceEndDate, commentaire, videoLink, videoCategory, nb_matchs, matchsDurationSum, scope, team_id, is_canceled, visibilityType, visibilityUserIds, updateSeries, effortDuration \} = req\.body;/g,
    `const { date, dateEnd, startTime, endTime, type, description, categorie, lieu, id_equipe_convié, recurrence, recurrenceCount, recurrenceEndDate, commentaire, videoLink, videoCategory, videoVisibilityType, videoTeamId, videoUserIds, nb_matchs, matchsDurationSum, scope, team_id, is_canceled, visibilityType, visibilityUserIds, updateSeries, effortDuration } = req.body;`
  );

  // Add to PUT /api/events/:id UPDATE query
  content = content.replace(
    /commentaire = \?,\n\s*video_link = \?,\n\s*video_category = \?,\n\s*nb_matchs = \?,\n\s*matchs_duration_sum = \?,/g,
    `commentaire = ?,
            video_link = ?,
            video_category = ?,
            video_visibility_type = ?,
            video_team_id = ?,
            video_user_ids = ?,
            nb_matchs = ?,
            matchs_duration_sum = ?,`
  );

  // Add to the params array for PUT /api/events/:id
  content = content.replace(
    /commentaire \|\| null,\n\s*videoLink \|\| null,\n\s*videoCategory \|\| null,\n\s*nb_matchs \|\| null,\n\s*matchsDurationSum \|\| null,/g,
    `commentaire || null,
        videoLink || null,
        videoCategory || null,
        videoVisibilityType || null,
        videoTeamId || null,
        videoUserIds ? JSON.stringify(videoUserIds) : null,
        nb_matchs || null,
        matchsDurationSum || null,`
  );

  await fs.writeFile(file, content, 'utf8');
  console.log("Updated index.js");
}

update();
