// Test data for the local API (apitest): one procedure to open from a push.
db.procedures.deleteMany({ procedureId: { $in: ['push-test-1', 'push-test-2'] } });
db.procedures.insertOne({
  procedureId: 'push-test-1',
  type: 'Gesetzgebung',
  period: 21,
  title: 'Push-Testvorgang zum Öffnen',
  currentStatus: 'Überwiesen',
  currentStatusHistory: [],
  tags: [],
  subjectGroups: [],
  importantDocuments: [],
  abstract: 'Nur für den lokalen Test.',
  activities: 0,
  voteDate: new Date(Date.now() + 3 * 24 * 3600 * 1000),
  submissionDate: new Date(),
  lastUpdateDate: new Date(),
  createdAt: new Date(),
  updatedAt: new Date(),
});
db.procedures.insertOne({
  procedureId: 'push-test-2',
  type: 'Gesetzgebung',
  period: 21,
  title: 'Zweiter Push-Testvorgang',
  currentStatus: 'Überwiesen',
  currentStatusHistory: [],
  tags: [],
  subjectGroups: [],
  importantDocuments: [],
  abstract: 'Nur für den lokalen Test.',
  activities: 0,
  voteDate: new Date(Date.now() + 3 * 24 * 3600 * 1000),
  submissionDate: new Date(),
  lastUpdateDate: new Date(),
  createdAt: new Date(),
  updatedAt: new Date(),
});
print('seeded procedure');
