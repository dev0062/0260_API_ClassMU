/**
 * HTTP Controller Broadcast Perkuliahan (delegasi penuh ke ManageBroadcastsUseCase).
 */
class BroadcastController {
  constructor({ manageBroadcastsUseCase }) {
    this.manageBroadcastsUseCase = manageBroadcastsUseCase;
    this.list = this.list.bind(this);
    this.detail = this.detail.bind(this);
    this.create = this.create.bind(this);
    this.update = this.update.bind(this);
    this.remove = this.remove.bind(this);
    this.markRead = this.markRead.bind(this);
  }

  async list(req, res, next) {
    try {
      const broadcasts = await this.manageBroadcastsUseCase.listByRole(req.user, req.query || {});
      return res.json(broadcasts);
    } catch (err) {
      return next(err);
    }
  }

  async detail(req, res, next) {
    try {
      const item = await this.manageBroadcastsUseCase.getDetail(req.user, req.params.id);
      return res.json(item);
    } catch (err) {
      return next(err);
    }
  }

  async create(req, res, next) {
    try {
      const created = await this.manageBroadcastsUseCase.create(req.user, req.body);
      return res.status(201).json(created);
    } catch (err) {
      return next(err);
    }
  }

  async update(req, res, next) {
    try {
      const updated = await this.manageBroadcastsUseCase.update(req.user, req.params.id, req.body);
      return res.json(updated);
    } catch (err) {
      return next(err);
    }
  }

  async remove(req, res, next) {
    try {
      await this.manageBroadcastsUseCase.remove(req.user, req.params.id);
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }

  async markRead(req, res, next) {
    try {
      await this.manageBroadcastsUseCase.markRead(req.user, req.params.id);
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = BroadcastController;
