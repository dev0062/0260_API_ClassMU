/**
 * HTTP Controller Manajemen User oleh Admin (delegasi penuh ke ManageUsersUseCase).
 */
class UserController {
  constructor({ manageUsersUseCase }) {
    this.manageUsersUseCase = manageUsersUseCase;
    this.list = this.list.bind(this);
    this.create = this.create.bind(this);
    this.update = this.update.bind(this);
    this.resetPassword = this.resetPassword.bind(this);
    this.remove = this.remove.bind(this);
  }

  async list(_req, res, next) {
    try {
      const users = await this.manageUsersUseCase.listUsers();
      return res.json(users);
    } catch (err) {
      return next(err);
    }
  }

  async create(req, res, next) {
    try {
      const created = await this.manageUsersUseCase.createUser(req.body);
      return res.status(201).json(created);
    } catch (err) {
      return next(err);
    }
  }

  async update(req, res, next) {
    try {
      const updated = await this.manageUsersUseCase.updateUser(req.params.id, req.body);
      return res.json(updated);
    } catch (err) {
      return next(err);
    }
  }

  async resetPassword(req, res, next) {
    try {
      const result = await this.manageUsersUseCase.resetPassword(req.params.id, req.body);
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  }

  async remove(req, res, next) {
    try {
      await this.manageUsersUseCase.deleteUser(req.user.id_user, req.params.id);
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = UserController;
