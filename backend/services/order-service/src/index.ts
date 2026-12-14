import { runService } from "@mamenu/backend-shared";
import { createRouter } from "./routes/index.js";

runService({ name: "order-service", createRouter });
