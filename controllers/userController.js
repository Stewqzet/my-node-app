class UserController {
  constructor(userService) {
    this.userService = userService;
  }

  async getUsers(ctx) {
    const users = await this.userService.getUsers();
    ctx.body = { data: users };
  }

  async createUser(ctx) {
    const user = await this.userService.createUser(ctx.request.body);
    ctx.status = 201;
    ctx.body = { data: user };
  }
}

module.exports = UserController;