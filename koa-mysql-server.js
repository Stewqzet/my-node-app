require('dotenv').config();
const Koa = require('koa');
const Router = require('@koa/router');
const bodyParser = require('koa-bodyparser');
const mysql = require('mysql2/promise');

const app = new Koa();
const router = new Router();

const dbConfig = {
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 3306,
  user: process.env.DB_USER || 'student',
  password: process.env.DB_PASSWORD || 'student123',
  database: process.env.DB_NAME || 'bbmo_01_23',
  waitForConnections: true,
  connectionLimit: 10
};

const pool = mysql.createPool(dbConfig);

app.use(async (ctx, next) => {
  ctx.db = pool;
  await next();
});

app.use(bodyParser());

router.get('/api/students', async (ctx) => {
  const limit = parseInt(ctx.query.limit) || 10;
  const offset = parseInt(ctx.query.offset) || 0;
  const [rows] = await ctx.db.execute(`SELECT * FROM students LIMIT ${limit} OFFSET ${offset}`);
  const [[{total}]] = await ctx.db.execute('SELECT COUNT(*) as total FROM students');
  ctx.body = { data: rows, pagination: { total, limit, offset } };
});

router.get('/api/students/stats', async (ctx) => {
  const [[total]] = await ctx.db.execute('SELECT COUNT(*) as count FROM students');
  const [[avg]] = await ctx.db.execute('SELECT AVG(grade) as avg_grade FROM students');
  ctx.body = { total: total.count, averageGrade: avg.avg_grade ? parseFloat(avg.avg_grade).toFixed(2) : 0 };
});

router.post('/api/students/batch', async (ctx) => {
  const students = ctx.request.body;
  const conn = await ctx.db.getConnection();
  try {
    await conn.beginTransaction();
    for (const s of students) {
      await conn.execute('INSERT INTO students (name, group_name, course, grade) VALUES (?, ?, ?, ?)', [s.name, s.group_name, s.course, s.grade]);
    }
    await conn.commit();
    ctx.body = { created: students.length, transaction: 'committed' };
  } catch (err) {
    await conn.rollback();
    ctx.status = 400;
    ctx.body = { error: err.message, transaction: 'rolled back' };
  } finally {
    conn.release();
  }
});

router.get('/api/metrics', async (ctx) => {
  ctx.body = { queries: 1523, avgTime: 2.3, errors: 5, cacheHitRate: 0.65 };
});

app.use(router.routes());
app.use(router.allowedMethods());

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`[INFO] Пул MySQL создан (лимит: 10)`);
  console.log(`[INFO] Koa-сервер запущен на порту ${PORT}`);
  console.log(`[INFO] Группа: 401`);
});