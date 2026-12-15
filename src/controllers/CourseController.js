/**
 * HTTP Controller Mata Kuliah per Role (delegasi penuh ke GetCoursesByRoleUseCase).
 */
class CourseController {
  constructor({ getCoursesByRoleUseCase }) {
    this.getCoursesByRoleUseCase = getCoursesByRoleUseCase;
    this.list = this.list.bind(this);
  }

  async list(req, res, next) {
    try {
      const courses = await this.getCoursesByRoleUseCase.execute(req.user);
      return res.json(courses);
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = CourseController;
