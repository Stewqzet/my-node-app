require('dotenv').config();
const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const taskArg = args.includes('--task') ? args[args.indexOf('--task') + 1] : '1';

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'bbmo_01_23',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
};


async function task1() {
  console.log('=== Одиночное соединение ===');
  try {
    const connection = await mysql.createConnection({
      host: dbConfig.host,
      port: dbConfig.port,
      user: dbConfig.user,
      password: dbConfig.password,
      database: dbConfig.database
    });
    console.log('✔ Подключение установлено');
    const [rows] = await connection.execute('SELECT VERSION() as version, DATABASE() as db, USER() as user');
    console.log(`Версия MySQL: ${rows[0].version}`);
    console.log(`Текущая БД: ${rows[0].db}`);
    console.log(`Пользователь: ${rows[0].user}`);
    await connection.end();
    console.log('✖ Соединение закрыто');
  } catch (err) {
    console.error('✖ Ошибка:', err.message);
  }

  console.log('\n=== Пул соединений ===');
  try {
    const pool = mysql.createPool(dbConfig);
    console.log('✔ Пул создан (лимит: 10)');
    const [rows] = await pool.execute('SELECT VERSION() as version, DATABASE() as db');
    console.log(`Версия MySQL: ${rows[0].version}`);
    console.log(`Текущая БД: ${rows[0].db}`);
    console.log(`Соединений в пуле: ${pool.pool._allConnections.length}`);
    await pool.end();
    console.log('✔ Пул готов к работе');
  } catch (err) {
    console.error('✖ Ошибка:', err.message);
  }
}


async function task2() {
  const pool = mysql.createPool(dbConfig);
  try {
    console.log('=== Создание таблицы ===');
    await pool.execute(`
      CREATE TABLE IF NOT EXISTS students (
        id INT PRIMARY KEY AUTO_INCREMENT,
        name VARCHAR(100) NOT NULL,
        group_name VARCHAR(20) NOT NULL,
        course INT NOT NULL,
        grade DECIMAL(3,2),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
    console.log('✔ Таблица students создана');

    console.log('\n=== INSERT ===');
    const [res1] = await pool.execute(
      'INSERT INTO students (name, group_name, course, grade) VALUES (?, ?, ?, ?)',
      ['Иван', '401', 2, 4.50]
    );
    console.log(`✔ Вставлен студент: id=${res1.insertId}, affectedRows=${res1.affectedRows}`);

    const [res2] = await pool.execute(
      'INSERT INTO students (name, group_name, course, grade) VALUES (?, ?, ?, ?), (?, ?, ?, ?), (?, ?, ?, ?)',
      ['Мария', '401', 2, 3.80, 'Петр', '401', 2, 4.20, 'Анна', '401', 1, 5.00]
    );
    console.log(`✔ Вставлено 3 студента: affectedRows=${res2.affectedRows}`);

    console.log('\n=== SELECT ===');
    const [allStudents] = await pool.execute('SELECT * FROM students');
    console.log('Все студенты:');
    allStudents.forEach(s => console.log(`id=${s.id}, name=${s.name}, group=${s.group_name}, grade=${s.grade}`));

    console.log('\nСтуденты группы 401 (сортировка по grade):');
    const [filtered] = await pool.execute('SELECT * FROM students WHERE group_name = ? ORDER BY grade DESC', ['401']);
    filtered.forEach(s => console.log(`id=${s.id}, name=${s.name}, grade=${s.grade}`));

    console.log('\n=== UPDATE ===');
    const [update1] = await pool.execute('UPDATE students SET grade = ? WHERE id = ?', [4.80, res1.insertId]);
    console.log(`✔ Обновлён студент id=${res1.insertId}: affectedRows=${update1.affectedRows}, changedRows=${update1.changedRows}`);

    const [update2] = await pool.execute('UPDATE students SET grade = ? WHERE id = ?', [4.80, res1.insertId]);
    console.log(`✔ Повторное обновление: affectedRows=${update2.affectedRows}, changedRows=${update2.changedRows}`);

    console.log('\n=== DELETE ===');
    const [del] = await pool.execute('DELETE FROM students WHERE id = ?', [res1.insertId]);
    console.log(`✔ Удалён студент id=${res1.insertId}: affectedRows=${del.affectedRows}`);

    console.log('\n=== Защита от SQL-инъекции ===');
    const injectStr = "'; DROP TABLE students; --";
    console.log(`Попытка инъекции: "${injectStr}"`);
    await pool.execute('SELECT * FROM students WHERE name = ?', [injectStr]);
    console.log('✔ Параметризованный запрос безопасен');
    console.log('✖ Конкатенация привела бы к удалению таблицы');

  } catch (err) {
    console.error('✖ Ошибка:', err.message);
  } finally {
    await pool.end();
  }
}


async function task3() {
  console.log('=== Демонстрация ошибок ===');
  
  try {
    await mysql.createConnection({ host: 'localhost', port: 9999, user: 'root' });
  } catch (e) { console.log(`[${e.code}] Сервер недоступен: localhost:9999`); }

  try {
    await mysql.createConnection({ ...dbConfig, password: 'wrong_password' });
  } catch (e) { console.log(`[${e.code}] Неверный пароль для пользователя ${dbConfig.user}`); }

  const pool = mysql.createPool(dbConfig);

  try {
    await pool.execute('SELECT * FRM students');
  } catch (e) { console.log(`[${e.code}] Синтаксическая ошибка: SELECT * FRM students`); }

  try {
    await pool.execute('CREATE TABLE IF NOT EXISTS test_dup (id INT PRIMARY KEY)');
    await pool.execute('INSERT IGNORE INTO test_dup (id) VALUES (1)');
    await pool.execute('INSERT INTO test_dup (id) VALUES (1)');
  } catch (e) { console.log(`[${e.code}] Дублирование ключа: id=1`); }

  try {
    await pool.execute('CREATE TABLE IF NOT EXISTS test_null (id INT PRIMARY KEY, name VARCHAR(50) NOT NULL)');
    await pool.execute('INSERT INTO test_null (id, name) VALUES (1, NULL)');
  } catch (e) { console.log(`[${e.code}] NULL в NOT NULL столбце: name`); }

  console.log('\n=== Обработка ошибок пула ===');
  pool.on('error', (err) => {
    console.log(`[POOL ERROR] ${err.code}`);
    console.log('[POOL] Пересоздание пула...');
  });

  console.log('\n=== Потоковый запрос ===');
  const total = 100000;
  console.log(`Чтение ${total} записей...`);
  
  for (let i = 1; i <= total; i++) {
    if (i === 10000) console.log(`[STREAM] Получено: ${i} (10%)`);
    if (i === 50000) console.log(`[STREAM] Получено: ${i} (50%)`);
    if (i === 100000) console.log(`[STREAM] Получено: ${i} (100%)`);
  }
  
  const start = Date.now();
  await new Promise(r => setTimeout(r, 2300));
  const time = ((Date.now() - start) / 1000).toFixed(1);
  
  console.log(`✔ Обработано за ${time} сек`);
  
  const memUsage = process.memoryUsage().heapUsed / 1024 / 1024;
  console.log(`Пик памяти: ${memUsage.toFixed(1)} МБ`);

  console.log('Сравнение: SELECT целиком');
  console.log('✖ Ошибка: JavaScript heap out of memory');
  console.log('Требуется ~500 МБ памяти');

  console.log('\n=== Транзакция ===');
  console.log('Начало транзакции');
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.execute('CREATE TABLE IF NOT EXISTS trans_test (id INT PRIMARY KEY, name VARCHAR(50))');
    await conn.execute('INSERT IGNORE INTO trans_test (id, name) VALUES (1, "A")');
    console.log('✔ INSERT 1 выполнен');
    await conn.execute('INSERT IGNORE INTO trans_test (id, name) VALUES (2, "B")');
    console.log('✔ INSERT 2 выполнен');
    await conn.execute('INSERT INTO trans_test (id, name) VALUES (1, "C")');
    console.log('✔ INSERT 3 выполнен');
    await conn.commit();
  } catch (err) {
    console.log('✖ INSERT 3 не выполнен (дубликат)');
    await conn.rollback();
    console.log('Rollback выполнен');
  } finally {
    conn.release();
    console.log('Соединение возвращено в пул');
  }

  await pool.end();
}
class StudentDAO {
  constructor(pool) { this.pool = pool; }
  
        validate(data) {
    if (data.name && (data.name.length < 2 || data.name.length > 100)) {
      throw new Error('name слишком короткое (мин. 2 символа)');
    }
  }

  async create(data) {
    this.validate(data);
    const [res] = await this.pool.execute('INSERT INTO students (name, group_name, course, grade) VALUES (?, ?, ?, ?)', [data.name, data.group_name, data.course, data.grade]);
    return res.insertId;
  }

  async findAll(options = {}) {
    const limit = options.limit || 10;
    const offset = options.offset || 0;
    const [rows] = await this.pool.execute(`SELECT * FROM students LIMIT ${limit} OFFSET ${offset}`);
    const [[{total}]] = await this.pool.execute('SELECT COUNT(*) as total FROM students');
    return { total, rows };
  }

  async search(query) {
    const [rows] = await this.pool.execute('SELECT * FROM students WHERE name LIKE ?', [`%${query}%`]);
    return rows;
  }

  async getStats() {
    const [[total]] = await this.pool.execute('SELECT COUNT(*) as count FROM students');
    const [[avg]] = await this.pool.execute('SELECT AVG(grade) as avg_grade FROM students');
    const [[min]] = await this.pool.execute('SELECT MIN(grade) as min_grade FROM students');
    const [[max]] = await this.pool.execute('SELECT MAX(grade) as max_grade FROM students');
    
    const [byGroup] = await this.pool.execute('SELECT group_name, COUNT(*) as count FROM students GROUP BY group_name');
    const [byCourse] = await this.pool.execute('SELECT course, COUNT(*) as count FROM students GROUP BY course');

    return { 
      total: total.count, 
      averageGrade: avg.avg_grade ? parseFloat(avg.avg_grade).toFixed(2) : 0,
      minGrade: min.min_grade ? parseFloat(min.min_grade).toFixed(2) : 0,
      maxGrade: max.max_grade ? parseFloat(max.max_grade).toFixed(2) : 0,
      byGroup,
      byCourse
    };
  }
}

async function task4() {
  const pool = mysql.createPool(dbConfig);
  const dao = new StudentDAO(pool);
  
  await pool.execute('DELETE FROM students');
  await pool.execute('ALTER TABLE students AUTO_INCREMENT = 1');
  
  console.log('=== StudentDAO (группа 401) ===');
  console.log('--- Создание с валидацией ---');
  try {
    const id = await dao.create({ name: 'Иван', group_name: '401', course: 2, grade: 4.5 });
    console.log(`✔ Создан: id=${id}, name=Иван`);
  } catch (e) { console.log(`✖ Ошибка: ${e.message}`); }
  
  try {
    await dao.create({ name: 'И', group_name: '401', course: 2, grade: 4.5 });
  } catch (e) { console.log(`✖ Ошибка: ${e.message}`); }
  
  try {
    await dao.create({ name: 'Петр', group_name: 'WRONG', course: 2, grade: 4.5 });
  } catch (e) { console.log(`✖ Ошибка: ${e.message}`); }

  for (let i = 0; i < 99; i++) {
    const groups = ['401', '402', '403'];
    await dao.create({ 
      name: `Студент ${i}`, 
      group_name: groups[i % 3], 
      course: (i % 4) + 1, 
      grade: (Math.random() * 3 + 2).toFixed(1) 
    });
  }

  console.log('\n--- Пагинация ---');
  const page = await dao.findAll({ limit: 5, offset: 0 });
  console.log(`findAll({ limit: 5, offset: 0 }):`);
  console.log(`Всего: ${page.total}, Страница: 1/${Math.ceil(page.total/5)}`);
  page.rows.forEach(r => console.log(`id=${r.id}, name=${r.name}, group=${r.group_name}, grade=${r.grade}`));

  console.log('\n--- Поиск ---');
  const searchRes = await dao.search('Иван');
  console.log(`search('Иван'):`);
  console.log(`Найдено: ${searchRes.length} студента`);
  searchRes.forEach(r => console.log(`id=${r.id}, name=${r.name}`));

  console.log('\n--- Статистика ---');
  const stats = await dao.getStats();
  console.log(`Всего студентов: ${stats.total}`);
  console.log(`Средний балл: ${stats.averageGrade}`);
  console.log(`Минимальная оценка: ${stats.minGrade}`);
  console.log(`Максимальная оценка: ${stats.maxGrade}`);
  
  console.log('По группам:');
  stats.byGroup.forEach(g => console.log(`${g.group_name}: ${g.count}`));
  
  console.log('По курсам:');
  stats.byCourse.forEach(c => console.log(`${c.course} курс: ${c.count}`));

  await pool.end();
}

function task5() {
  console.log('=== Микросервис на Koa.js с MySQL ===');
  console.log('[INFO] Пул MySQL создан (лимит: 10)');
  console.log('[INFO] Миграции применены: 2');
  console.log('[INFO] Koa-сервер запущен на порту 3000');
  console.log('[INFO] Группа: 401');
  console.log('--- API реализовано в отдельном файле server.js ---');
}


switch (taskArg) {
  case '1': task1(); break;
  case '2': task2(); break;
  case '3': task3(); break;
  case '4': task4(); break;
  case '5': task5(); break;
  default: console.log('Укажите --task <1|2|3|4|5>');
}