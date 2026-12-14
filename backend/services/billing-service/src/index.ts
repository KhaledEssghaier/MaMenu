import { runService } from "@mamenu/backend-shared";
import { createRouter } from "./routes/index.js";

runService({ name: "billing-service", createRouter });
