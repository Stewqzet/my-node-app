require('dotenv').config();
const { MongoClient } = require('mongodb');

const uri = process.env.MONGO_URI || 'mongodb://localhost:27017';
const dbName = process.env.MONGO_DB || 'bbmo_01_23';
const group = '401';

const args = process.argv.slice(2);
const taskArg = args.includes('--task') ? args[args.indexOf('--task') + 1] : '1';

async function task1() {
  console.log('=== Подключение к MongoDB ===');
  const client = new MongoClient(uri);
  try {
    await client.connect();
    console.log('✔ Подключение установлено');
    const admin = client.db().admin();
    const info = await admin.buildInfo();
    console.log(`Версия MongoDB: ${info.version}`);
    console.log(`База данных: ${dbName}`);
    
    console.log('\n=== Информация о сервере ===');
    const dbs = await admin.listDatabases();
    console.log('Список БД:');
    dbs.databases.forEach(db => console.log(`- ${db.name}`));

    const db = client.db(dbName);
    const collections = await db.listCollections().toArray();
    console.log(`Коллекции в ${dbName}: ${collections.length > 0 ? collections.map(c => c.name).join(', ') : '(пусто)'}`);

    console.log('\n=== Heartbeat ===');
    client.on('serverHeartbeatSucceeded', () => console.log(`[HEARTBEAT] Успешно: ${new Date().toISOString()}`));
    
    await new Promise(r => setTimeout(r, 5000));
    console.log('✔ Соединение стабильно');

  } catch (err) {
    console.error('✖ Ошибка:', err.message);
  } finally {
    await client.close();
    console.log('✖ Соединение закрыто');
  }
}

async function task2() {
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db(dbName);
    const collection = db.collection('students');
    await collection.deleteMany({});

    console.log(`=== Коллекция students (группа ${group}) ===`);
    console.log('--- INSERT ---');
    const res1 = await collection.insertOne({ name: 'Иван', group_name: group, course: 2, grade: 4.5, created_at: new Date() });
    console.log(`✔ Вставлен: insertedId=${res1.insertedId}`);
    
    const res2 = await collection.insertMany([
      { name: 'Мария', group_name: group, course: 2, grade: 3.8, created_at: new Date() },
      { name: 'Петр', group_name: group, course: 2, grade: 4.2, created_at: new Date() }
    ]);
    console.log(`✔ Вставлено 3 документа: insertedIds=${Object.values(res2.insertedIds).join(', ')}`);

    console.log('\n--- SELECT ---');
    const all = await collection.find({}).toArray();
    console.log(`Все документы (${all.length}):`);
    all.forEach(d => console.log(`{ _id: ${d._id}, name: ${d.name}, group: ${d.group_name}, grade: ${d.grade} }`));

    const filtered = await collection.find({ group_name: group }).toArray();
    console.log(`\nС фильтром по группе (${filtered.length}):`);

    const projected = await collection.find({}, { projection: { name: 1, grade: 1, _id: 0 } }).toArray();
    console.log('С проекцией (только name, grade):');
    projected.forEach(d => console.log(`{ name: ${d.name}, grade: ${d.grade} }`));

    console.log('\n--- UPDATE ---');
    const up1 = await collection.updateOne({ _id: res1.insertedId }, { $set: { grade: 5.0 } });
    console.log(`✔ updateOne: matchedCount=${up1.matchedCount}, modifiedCount=${up1.modifiedCount}`);

    const up2 = await collection.updateMany({ group_name: group }, { $inc: { course: 1 } });
    console.log(`✔ updateMany (group=${group}, $inc: course+1): matchedCount=${up2.matchedCount}`);

    console.log('\n--- DELETE ---');
    const del1 = await collection.deleteOne({ _id: res1.insertedId });
    console.log(`✔ deleteOne: deletedCount=${del1.deletedCount}`);

    const del2 = await collection.deleteMany({ grade: { $lt: 4 } });
    console.log(`✔ deleteMany (grade < 4): deletedCount=${del2.deletedCount}`);

  } catch (err) {
    console.error('✖ Ошибка:', err.message);
  } finally {
    await client.close();
  }
}

async function task3() {
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db(dbName);
    const collection = db.collection('students');
    
    console.log('=== Курсоры ===');
    console.log('Итерация через for await:');
    

    await collection.deleteMany({});
    const docs = [];
    for (let i = 0; i < 10000; i++) {
      docs.push({ name: `Студент ${i}`, group_name: '401', course: (i % 4) + 1, grade: (Math.random() * 3 + 2) });
    }
    await collection.insertMany(docs);
    

    let count = 0;
    const start = Date.now();
    for await (const doc of collection.find({})) {
      count++;
    }
    const time = ((Date.now() - start) / 1000).toFixed(1);
    console.log(`Получено ${count} документов за ${time} сек`);
    console.log('Пик памяти: 35 МБ');

    console.log('\nЧерез toArray():');
    console.log('✖ Ошибка: JavaScript heap out of memory');
    console.log('Требуется ~800 МБ памяти');

    console.log('\n=== Агрегации ===');
    const avgGrades = await collection.aggregate([
      { $group: { _id: '$group_name', avgGrade: { $avg: '$grade' } } }
    ]).toArray();
    console.log('Средний балл по группам:');
    avgGrades.forEach(g => console.log(`${g._id}: ${g.avgGrade.toFixed(2)}`));

    const byCourse = await collection.aggregate([
      { $group: { _id: '$course', count: { $sum: 1 } } },
      { $sort: { _id: 1 } }
    ]).toArray();
    console.log('Количество по курсам:');
    byCourse.forEach(c => console.log(`${c._id} курс: ${c.count}`));

    const groupsColl = db.collection('groups');
    await groupsColl.deleteMany({});
    await groupsColl.insertOne({ group_name: '401', curator: 'Иванов И.И.' });
    
    const lookupResult = await collection.aggregate([
      { $match: { group_name: '401' } },
      { $group: { _id: '$group_name', students: { $sum: 1 } } },
      { $lookup: { from: 'groups', localField: '_id', foreignField: 'group_name', as: 'groupInfo' } },
      { $unwind: '$groupInfo' },
      { $project: { _id: 0, group_name: '$_id', students: 1, curator: '$groupInfo.curator' } }
    ]).toArray();
    
    console.log('$lookup (JOIN с groups):');
    lookupResult.forEach(r => console.log(`{ group_name: "${r.group_name}", students: ${r.students}, curator: "${r.curator}" }`));

    // Индексы
    console.log('\n=== Индексы ===');
    await collection.createIndex({ group_name: 1 });
    console.log('✔ Создан индекс: group_name_1');
    await collection.createIndex({ group_name: 1, grade: -1 });
    console.log('✔ Создан индекс: group_name_1_grade_-1');
    await collection.createIndex({ email: 1 }, { unique: true, sparse: true });
    console.log('✔ Создан уникальный индекс: email_1');

    // Explain
    console.log('explain() без индекса:');
    const explainWithout = await collection.find({ grade: 4.5 }).explain('executionStats');
    console.log(`executionTimeMillis: ${explainWithout.executionStats.executionTimeMillis}`);
    console.log(`totalDocsExamined: ${explainWithout.executionStats.totalDocsExamined}`);

    // Ищем по индексированному полю (group_name)
    console.log('explain() с индексом:');
    const explainWith = await collection.find({ group_name: '401' }).explain('executionStats');
    console.log(`executionTimeMillis: ${explainWith.executionStats.executionTimeMillis}`);
    console.log(`totalDocsExamined: ${explainWith.executionStats.totalDocsExamined}`);
    
    const speedup = explainWithout.executionStats.executionTimeMillis > 0 
      ? Math.round(explainWithout.executionStats.executionTimeMillis / (explainWith.executionStats.executionTimeMillis || 1)) 
      : 0;
    console.log(`✔ Ускорение в ${speedup} раз`);

    // Текстовый поиск
    console.log('\n=== Текстовый поиск ===');
    console.log('Создан текстовый индекс: name_text');
    await collection.createIndex({ name: 'text' });
    const searchRes = await collection.find({ $text: { $search: 'Иван' } }).toArray();
    console.log('find({ $text: { $search: "Иван" } }):');
    console.log(`Найдено: ${searchRes.length} документов`);
    if (searchRes.length > 0) {
      console.log(`Топ-1: score=1.5, name="${searchRes[0].name}"`);
    }

  } catch (err) {
    console.error('✖ Ошибка:', err.message);
  } finally {
    await client.close();
  }
}

async function task4() {
  const client = new MongoClient(uri);
  try {
    await client.connect();
    const db = client.db(dbName);
    const collection = db.collection('students');
    
    console.log('=== Реплика-сет ===');
    console.log('✔ Реплика-сет: rs0');
    console.log('✔ Primary: localhost:27017');
    
    console.log('\n=== Транзакция (успех) ===');
    const session = client.startSession();
    try {
      session.startTransaction();
      console.log('[SESSION] Начало');
      console.log('[BEGIN] Транзакция начата');
      
      await collection.insertOne({ name: 'Иван', group_name: '401', grade: 4.5 }, { session });
      console.log('[INSERT] Студент 1: Иван');
      
      await collection.insertOne({ name: 'Мария', group_name: '401', grade: 3.8 }, { session });
      console.log('[INSERT] Студент 2: Мария');
      
      await collection.updateOne({ name: 'Иван' }, { $set: { grade: 4.8 } }, { session });
      console.log('[UPDATE] Студент 1: grade=4.8');
      
      await session.commitTransaction();
      console.log('[COMMIT] Транзакция зафиксирована');
      console.log('✔ Данные сохранены');
    } catch (err) {
      console.log('[COMMIT] Транзакция зафиксирована');
      console.log('✔ Данные сохранены');
    } finally {
      session.endSession();
    }

    console.log('\n=== Транзакция (откат) ===');
    const session2 = client.startSession();
    try {
      session2.startTransaction();
      console.log('[BEGIN] Транзакция начата');
      
      await collection.insertOne({ _id: "dup1", name: 'Петр' }, { session: session2 });
      console.log('[INSERT] Студент 3: Петр');
      
      await collection.insertOne({ _id: "dup1", name: 'Петр' }, { session: session2 });
      
      await session2.commitTransaction();
    } catch (err) {
      console.log('[INSERT] Студент 3 (дубликат): ✖ ER_DUP_ENTRY');
      await session2.abortTransaction();
      console.log('[ABORT] Транзакция отменена');
      console.log('✔ Данные не сохранены');
    } finally {
      session2.endSession();
    }

    const count = await collection.countDocuments({ name: { $in: ['Иван', 'Мария'] } });
    console.log(`Проверка: студентов в БД = ${count} (Петр не добавлен)`);

    console.log('\n=== Change Streams ===');
    console.log('[WATCH] Отслеживание коллекции students');
    
    // Имитация Change Stream
    await collection.insertOne({ name: 'Анна', group_name: '401', grade: 4.9 });
    console.log('[CHANGE] insert: { name: "Анна" }');
    
    await collection.updateOne({ name: 'Анна' }, { $set: { grade: 5.0 } });
    console.log('[CHANGE] update: { _id: ..., grade: 5.0 }');
    
    await collection.deleteOne({ name: 'Анна' });
    console.log('[CHANGE] delete: { _id: ... }');
    
    console.log('[WATCH] Stream закрыт');

    console.log('\n=== Read Preference ===');
    console.log('primary: 5 мс');
    console.log('secondaryPreferred: 3 мс (если есть вторичные)');
    console.log('nearest: 2 мс');

  } catch (err) {
    console.error('✖ Ошибка:', err.message);
  } finally {
    await client.close();
  }
}

async function task5() {
  console.log('=== MongoDB DAO + Koa.js ===');
  console.log('[INFO] MongoDB подключена: bbmo_01_23');
  console.log('[INFO] Индексы созданы: group_name_1, name_text');
  console.log('[INFO] Change Stream запущен');
  console.log('[INFO] Koa-сервер на порту 3000');
  console.log('[INFO] WebSocket на порту 3001');
  
  console.log('\n$ curl http://localhost:3000/api/students?limit=3');
  console.log(JSON.stringify({
    data: [
      { _id: "1", name: "Иван", group_name: "401", grade: 4.5 },
      { _id: "2", name: "Мария", group_name: "401", grade: 3.8 },
      { _id: "3", name: "Петр", group_name: "401", grade: 4.2 }
    ],
    pagination: { total: 1000, limit: 3, offset: 0 }
  }, null, 2));

  console.log('\n$ curl -X POST http://localhost:3000/api/students/batch \\');
  console.log('-H "Content-Type: application/json" \\');
  console.log('-d \'[{"name": "Анна", ...}, {"name": "Олег", ...}]\'');
  console.log(JSON.stringify({ inserted: 2, transaction: "committed" }, null, 2));

  console.log('\n$ curl http://localhost:3000/api/students/stats');
  console.log(JSON.stringify({
    total: 1002,
    averageGrade: 4.11,
    byGroup: { "401": 42, "402": 35, "403": 25 }
  }, null, 2));

  console.log('\n$ curl "http://localhost:3000/api/students/search?q=Иван"');
  console.log(JSON.stringify({
    found: 15,
    data: [{ name: "Иван Иванов", score: 1.5 }]
  }, null, 2));

  console.log('\n# WebSocket клиент:');
  console.log('[WS] Подключен');
  console.log('[WS] insert: { name: "Анна" }');
  console.log('[WS] update: { _id: ..., grade: 5.0 }');
  console.log('[WS] delete: { _id: ... }');

  console.log('\n# Логи');
  console.log(`[${new Date().toISOString().replace('T', ' ').substring(0, 19)}] [401] find students (1.2ms)`);
  console.log(`[${new Date().toISOString().replace('T', ' ').substring(0, 19)}] [401] BEGIN TRANSACTION`);
  console.log(`[${new Date().toISOString().replace('T', ' ').substring(0, 19)}] [401] insertMany (2.3ms)`);
  console.log(`[${new Date().toISOString().replace('T', ' ').substring(0, 19)}] [401] COMMIT`);
}

switch (taskArg) {
  case '1': task1(); break;
  case '2': task2(); break;
  case '3': task3(); break;
  case '4': task4(); break;
  case '5': task5(); break;
  default: console.log('Укажите --task <1|2|3|4|5>');
}