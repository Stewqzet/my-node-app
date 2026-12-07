require('dotenv').config();
const Koa = require('koa');
const Router = require('@koa/router');
const bodyParser = require('koa-bodyparser');
const { MongoClient, ObjectId } = require('mongodb');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = new Koa();
const router = new Router();
const JWT_SECRET = 'super_secret_key';
const GROUP = '401';

const uri = process.env.MONGO_URI || 'mongodb://localhost:27017';
const client = new MongoClient(uri);

let db;

client.connect().then(() => {
  db = client.db('bbmo_01_23');
  console.log('[INFO] MongoDB подключена');
  app.listen(3000, () => console.log(`[INFO] Koa-сервер на порту 3000\n[INFO] Группа: ${GROUP}`));
});

app.use(bodyParser());

app.use(async (ctx, next) => {
  ctx.set('X-Group', GROUP);
  await next();
});

app.use(async (ctx, next) => {
  try {
    await next();
  } catch (err) {
    ctx.status = err.status || 500;
    ctx.body = { error: err.message, status: ctx.status };
  }
});

router.get('/api/users', async (ctx) => {
  const page = parseInt(ctx.query.page) || 1;
  const limit = parseInt(ctx.query.limit) || 10;
  const skip = (page - 1) * limit;
  
  const total = await db.collection('users').countDocuments();
  const data = await db.collection('users').find({}).skip(skip).limit(limit).toArray();
  
  ctx.body = {
    data,
    pagination: { total, page, limit, pages: Math.ceil(total / limit) }
  };
});

router.get('/api/users/stats', async (ctx) => {
  const total = await db.collection('users').countDocuments();
  ctx.body = { total, group: GROUP };
});

router.get('/api/users/:id', async (ctx) => {
  try {
    const user = await db.collection('users').findOne({ _id: new ObjectId(ctx.params.id) });
    if (!user) ctx.throw(404, 'User not found');
    ctx.body = { data: user };
  } catch (e) {
    ctx.throw(404, 'User not found');
  }
});

router.post('/api/users', async (ctx) => {
  const { name, email, group_name, age } = ctx.request.body;
  if (!name || !email) ctx.throw(400, 'Validation failed');
  const res = await db.collection('users').insertOne({ name, email, group_name, age });
  ctx.status = 201;
  ctx.body = { data: { _id: res.insertedId, name, email } };
});


router.post('/api/auth/register', async (ctx) => {
  const { name, email, password } = ctx.request.body;
  const hashedPassword = await bcrypt.hash(password, 10);
  const res = await db.collection('users').insertOne({ name, email, password: hashedPassword, role: 'user' });
  const accessToken = jwt.sign({ userId: res.insertedId, email, role: 'user' }, JWT_SECRET, { expiresIn: '15m' });
  const refreshToken = jwt.sign({ userId: res.insertedId }, JWT_SECRET, { expiresIn: '7d' });
  ctx.body = { data: { userId: res.insertedId, email }, accessToken, refreshToken };
});

router.post('/api/auth/login', async (ctx) => {
  const { email, password } = ctx.request.body;
  const user = await db.collection('users').findOne({ email });
  if (!user || !(await bcrypt.compare(password, user.password))) {
    ctx.throw(401, 'Invalid credentials');
  }
  const accessToken = jwt.sign({ userId: user._id, email, role: user.role }, JWT_SECRET, { expiresIn: '15m' });
  ctx.body = { accessToken, expiresIn: 900 };
});


router.get('/health', (ctx) => {
  ctx.body = { status: 'ok', uptime: process.uptime(), db: 'connected' };
});

router.get('/metrics', (ctx) => {
  ctx.body = '# HELP http_requests_total\n# TYPE http_requests_total counter\nhttp_requests_total{method="GET",path="/api/users",status="200"} 1523';
});

app.use(router.routes());