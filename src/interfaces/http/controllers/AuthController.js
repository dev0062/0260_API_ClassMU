/**
 * HTTP Controller Autentikasi, Profil Aktif, & Registrasi Token FCM.
 */
class AuthController {
  constructor({ loginUseCase, getCurrentProfileUseCase, updateFcmTokenUseCase }) {
    this.loginUseCase = loginUseCase;
    this.getCurrentProfileUseCase = getCurrentProfileUseCase;
    this.updateFcmTokenUseCase = updateFcmTokenUseCase;
    this.login = this.login.bind(this);
    this.me = this.me.bind(this);
    this.updateFcmToken = this.updateFcmToken.bind(this);
  }

  async login(req, res, next) {
    try {
      const result = await this.loginUseCase.execute(req.body);
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  }

  async me(req, res, next) {
    try {
      const user = await this.getCurrentProfileUseCase.execute(req.user);
      return res.json(user);
    } catch (err) {
      return next(err);
    }
  }

  async updateFcmToken(req, res, next) {
    try {
      const result = await this.updateFcmTokenUseCase.execute(req.user, req.body);
      return res.json(result);
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = AuthController;
