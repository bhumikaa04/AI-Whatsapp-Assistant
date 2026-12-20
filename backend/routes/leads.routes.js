
const express = require("express");
const router = express.Router();

const {
  getAllCustomers,
} = require("../controllers/leads.controllers");

const  authMiddleware  = require("../middlewares/auth");

router.get("/", authMiddleware, getAllCustomers);

module.exports = router;
