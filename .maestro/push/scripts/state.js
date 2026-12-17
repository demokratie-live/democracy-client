// Prints push state of all devices that have a switch or a token (no other data).
db.devices.find({ $or: [{ 'notificationSettings.enabled': true }, { 'pushTokens.0': { $exists: true } }] },
  { _id: 0, 'pushTokens.os': 1, 'pushTokens.token': 1, notificationSettings: 1 }).forEach((d) =>
  print(JSON.stringify({ tokens: (d.pushTokens || []).map((t) => `${t.os}:${t.token.slice(0, 8)}…(${t.token.length})`),
    enabled: d.notificationSettings.enabled, outcome: d.notificationSettings.outcomePushs,
    conferenceWeek: d.notificationSettings.conferenceWeekPushs, procedures: (d.notificationSettings.procedures || []).length })));
