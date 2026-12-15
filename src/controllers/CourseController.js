const AppError = require('../utils/AppError');
const { USER_ROLES } = require('../utils/srsRules');
const { toCourseDto } = require('../utils/dtoMapper');

/**
 * Controller Mata Kuliah per Role (Model: MataKuliah, Krs, User, Dosen).
 */
class CourseController {
  constructor({ models }) {
    this.models = models;
    this.list = this.list.bind(this);
  }

  async list(req, res, next) {
    try {
      const actor = req.user;
      const { MataKuliah, Krs, User, Dosen } = this.models;
      const dosenInclude = [
        {
          model: User,
          as: 'dosenUser',
          attributes: ['userid'],
          include: [{ model: Dosen, as: 'dosenProfile', attributes: ['namadosen'], required: false }],
          required: false,
        },
      ];

      if (actor.role === USER_ROLES.DOSEN) {
        const rows = await MataKuliah.findAll({
          where: { userid: actor.id_user },
          include: dosenInclude,
          order: [['kodemk', 'ASC']],
        });
        return res.json(rows.map((row) => toCourseDto(row)));
      }

      if (actor.role === USER_ROLES.MAHASISWA) {
        const krsRows = await Krs.findAll({
          where: { userid: actor.id_user },
          include: [
            {
              model: MataKuliah,
              as: 'mataKuliah',
              include: dosenInclude,
              required: true,
            },
          ],
          order: [[{ model: MataKuliah, as: 'mataKuliah' }, 'kodemk', 'ASC']],
        });
        return res.json(krsRows.map((entry) => toCourseDto(entry.mataKuliah, entry.semester)));
      }

      throw new AppError(403, 'Admin tidak memiliki mata kuliah perkuliahan.');
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = CourseController;
