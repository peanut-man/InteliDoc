const Document = require("../models/Document");

const getMetrics = async () => {
  const [totalDocuments, completedDocuments, failedDocuments, processingStats] = await Promise.all([
    Document.countDocuments({}),
    Document.countDocuments({ status: "completed" }),
    Document.countDocuments({ status: "failed" }),
    Document.aggregate([
      {
        $group: {
          _id: null,
          avg_processing_time: { $avg: "$processing_time" }
        }
      }
    ])
  ]);

  const avgProcessingTime = processingStats[0]?.avg_processing_time || 0;
  const successRate = totalDocuments > 0 ? (completedDocuments / totalDocuments) * 100 : 0;

  return {
    avg_processing_time: Number(avgProcessingTime.toFixed(2)),
    success_rate: Number(successRate.toFixed(2)),
    failed_documents: failedDocuments
  };
};

module.exports = {
  getMetrics
};