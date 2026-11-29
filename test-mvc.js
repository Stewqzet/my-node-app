const { MongoClient } = require('mongodb');
require('dotenv').config();

const uri = process.env.MONGO_URI || 'mongodb://localhost:27017';
const client = new MongoClient(uri);

async function run() {
  await client.connect();
  const db = client.db('bbmo_01_23');
  console.log('[INFO] MongoDB подключена');

  const User = require('./models/user');
  const userModel = new User(db);
  
  const UserService = require('./services/userService');
  const service = new UserService(userModel);
  
  const UserController = require('./controllers/userController');
  const controller = new UserController(service);


  const allUsers = await userModel.findAll();
  console.log(`[MODEL] Найдено пользователей в БД: ${allUsers.length}`);

  await service.getUsers();


  const fakeCtx = { body: null, status: 200 };
  await controller.getUsers(fakeCtx);
  console.log(`[CONTROLLER] Ответ отправлен, статус: ${fakeCtx.status}`);

  const testEmail = 'test@example.com';
  try {
    await service.createUser({ name: 'Иван', email: testEmail, group_name: '401', age: 20 });
    console.log(`[SERVICE] Email отправлен: ${testEmail}`);
    console.log(JSON.stringify({ data: { name: 'Иван', email: testEmail } }, null, 2));
  } catch (e) {
    console.log(JSON.stringify({ error: e.message, status: 409 }, null, 2));
  }

  await client.close();
}

run();