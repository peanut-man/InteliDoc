const metricsService = require("../services/metricsService");

const getMetrics = async (req, res, next) => {
  try {
    const metrics = await metricsService.getMetrics();

    res.status(200).json({
      success: true,
      data: metrics
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getMetrics
};