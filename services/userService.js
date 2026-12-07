class UserService {
  constructor(userModel) {
    this.userModel = userModel;
  }

  async getUsers() {
    console.log('[SERVICE] Получение всех пользователей');
    return await this.userModel.findAll();
  }

  async createUser(data) {
    console.log(`[SERVICE] Создание пользователя: ${data.email}`);
    const existing = await this.userModel.findByEmail(data.email);
    if (existing) {
      console.log('[SERVICE] Email уже существует');
      throw new Error('Email already exists');
    }
    return await this.userModel.create(data);
  }
}

module.exports = UserService;