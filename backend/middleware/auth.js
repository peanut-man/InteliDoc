const jwt = require("jsonwebtoken");
const User = require("../models/User");
const ApiError = require("../utils/ApiError");

const JWT_SECRET = process.env.JWT_SECRET || "intelidoc_secret_key_change_me_in_prod";

const protect = async (req, res, next) => {
  try {
    let token;
    
    if (req.headers.authorization && req.headers.authorization.startsWith("Bearer")) {
      token = req.headers.authorization.split(" ")[1];
    }
    
    if (!token) {
      throw new ApiError(401, "You are not logged in. Please log in to get access.");
    }
    
    const decoded = jwt.verify(token, JWT_SECRET);
    
    const currentUser = await User.findById(decoded.id);
    if (!currentUser) {
      throw new ApiError(401, "The user belonging to this token no longer exists.");
    }
    
    req.user = currentUser;
    next();
  } catch (error) {
    if (error.name === "JsonWebTokenError") {
      next(new ApiError(401, "Invalid token. Please log in again."));
    } else if (error.name === "TokenExpiredError") {
      next(new ApiError(401, "Your token has expired. Please log in again."));
    } else {
      next(error);
    }
  }
};

const restrictTo = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new ApiError(403, "You do not have permission to perform this action."));
    }
    next();
  };
};

module.exports = {
  protect,
  restrictTo
};
