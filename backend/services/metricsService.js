const Document = require("../models/Document");

const getMetrics = async () => {
  const [totalDocuments, completedDocuments, failedDocuments, processingDocuments, processingStats, errorBuckets] = await Promise.all([
    Document.countDocuments({}),
    Document.countDocuments({ status: "completed" }),
    Document.countDocuments({ status: "failed" }),
    Document.countDocuments({ status: "processing" }),
    Document.aggregate([
      {
        $group: {
          _id: null,
          avg_processing_time: { $avg: "$processing_time" }
        }
      }
    ]),
    Document.aggregate([
      {
        $project: {
          errors: {
            $cond: [
              { $isArray: "$validation.errors" },
              "$validation.errors",
              []
            ]
          }
        }
      },
      { $unwind: "$errors" },
      {
        $project: {
          category: {
            $let: {
              vars: {
                firstToken: {
                  $arrayElemAt: [{ $split: ["$errors", ":"] }, 0]
                }
              },
              in: {
                $trim: {
                  input: "$$firstToken"
                }
              }
            }
          }
        }
      },
      {
        $group: {
          _id: {
            $cond: [
              { $or: [{ $eq: ["$category", null] }, { $eq: ["$category", ""] }] },
              "Other",
              "$category"
            ]
          },
          count: { $sum: 1 }
        }
      },
      { $sort: { count: -1 } },
      { $limit: 8 }
    ])
  ]);

  const avgProcessingTime = processingStats[0]?.avg_processing_time || 0;
  const successRate = totalDocuments > 0 ? (completedDocuments / totalDocuments) * 100 : 0;

  const statusDistribution = [
    { name: "Completed", value: completedDocuments },
    { name: "Failed", value: failedDocuments },
    { name: "Processing", value: processingDocuments }
  ];

  const errorDistribution = errorBuckets.map((entry) => ({
    name: entry._id || "Other",
    value: entry.count
  }));

  return {
    total_documents: totalDocuments,
    completed_documents: completedDocuments,
    processing_documents: processingDocuments,
    avg_processing_time: Number(avgProcessingTime.toFixed(2)),
    success_rate: Number(successRate.toFixed(2)),
    failed_documents: failedDocuments,
    status_distribution: statusDistribution,
    error_distribution: errorDistribution
  };
};

module.exports = {
  getMetrics
};