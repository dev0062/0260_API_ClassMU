/**
 * HTTP Controller Autentikasi (delegasi penuh ke LoginUseCase).
 */
class AuthController {
  constructor({ loginUseCase }) {
    this.loginUseCase = loginUseCase;
    this.login = this.login.bind(this);
  }

  async login(req, res, next) {
    try {
      const result = await this.loginUseCase.execute(req.body);
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = AuthController;
