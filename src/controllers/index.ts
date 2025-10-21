import { Request, Response } from "express";
import { AuthController } from "./authController";
import { DbController } from "./dbController";
import * as transferController from "./transferController";
import * as signController from "./signController";
import * as paymentVAController from "./paymentVAController";

export class IndexController {
  public getIndex(req: Request, res: Response): void {
    res.send("Welcome to the Express and Next.js TypeScript application!");
  }
}

export {
  paymentVAController,
  AuthController,
  DbController,
  transferController,
  signController,
};
