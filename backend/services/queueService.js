const documentService = require("./documentService");
const aiService = require("./aiService");
const logger = require("../utils/logger");

class JobQueue {
  constructor(concurrency = 2) {
    this.concurrency = concurrency;
    this.activeWorkers = 0;
    this.queue = [];
  }

  async add(document, prompt) {
    this.queue.push({ document, prompt });
    this.processNext();
  }

  async processNext() {
    if (this.activeWorkers >= this.concurrency || this.queue.length === 0) {
      return;
    }

    this.activeWorkers++;
    const { document, prompt } = this.queue.shift();

    try {
      logger.info(`Starting background extraction job for document: ${document._id} (Active: ${this.activeWorkers}/${this.concurrency})`);
      await aiService.processDocumentExtraction(document, prompt);
    } catch (error) {
      logger.error(`Error processing background job for document ${document._id}: ${error.message}`);
    } finally {
      this.activeWorkers--;
      this.processNext();
    }
  }

  async recoverStuckJobs() {
    try {
      const promptService = require("./promptService");
      const result = await documentService.listDocuments({ status: "processing" }, { limit: 100 });
      if (result.items.length > 0) {
        logger.info(`Recovering ${result.items.length} stuck extraction jobs from database...`);
        const latestPrompt = await promptService.getLatestPrompt();
        for (const doc of result.items) {
          this.add(doc, latestPrompt);
        }
      }
    } catch (error) {
      logger.error(`Failed to recover stuck jobs: ${error.message}`);
    }
  }
}

module.exports = new JobQueue();
