// Everything the Construction Script asks its worker (ADR 0014).

import {
  type After,
  afterJob,
  type AfterRequest,
  type Look,
  lookJob,
  type LookRequest,
  type Order,
  orderJob,
  type OrderRequest,
} from "./auto-look";
import { type BoardJob, boardJob, type BoardRequest } from "./board-job";

export type ConstructionRequest =
  | BoardRequest
  | LookRequest
  | OrderRequest
  | AfterRequest;
export type ConstructionAnswer = BoardJob | Look | Order | After;

export const answerConstruction = (
  request: ConstructionRequest
): ConstructionAnswer => {
  if (!("ask" in request)) {
    return boardJob(request);
  }
  switch (request.ask) {
    case "look":
      return lookJob(request);
    case "order":
      return orderJob(request);
    case "after":
      return afterJob(request);
  }
};
