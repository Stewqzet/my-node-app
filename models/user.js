class User {
  constructor(db) {
    this.collection = db.collection('users');
  }

  async findAll() {
    return await this.collection.find({}).toArray();
  }

  async findById(id) {
    return await this.collection.findOne({ _id: id });
  }

  async findByEmail(email) {
    return await this.collection.findOne({ email });
  }

  async create(data) {
    return await this.collection.insertOne(data);
  }
}

module.exports = User;