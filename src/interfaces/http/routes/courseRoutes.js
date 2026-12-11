const express = require('express');
const { USER_ROLES } = require('../../../domain/constants/srsRules');
const { requireRole } = require('../middleware/authMiddleware');

function createCourseRouter({ courseController, authenticateToken }) {
  const router = express.Router();

  // GET /api/courses (REQ-DSN-1 untuk Dosen, REQ-MHS-1 untuk Mahasiswa)
  router.get(
    '/',
    authenticateToken,
    requireRole(USER_ROLES.DOSEN, USER_ROLES.MAHASISWA),
    courseController.list
  );

  return router;
}

module.exports = createCourseRouter;
