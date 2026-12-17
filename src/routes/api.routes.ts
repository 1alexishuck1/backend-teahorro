import { Router } from 'express';
import {
  compareHandler,
  compareStreamHandler,
  getBankPromosHandler,
  getOffersHandler,
  getVisitorsCountHandler,
  listPaymentMethodsHandler,
  listSupermarketsHandler,
  parseNaturalListHandler,
  registerVisitHandler,
  searchProductsHandler,
  triggerSyncHandler,
} from '../controllers/compare.controller';
import {
  createListHandler,
  deleteListHandler,
  getListsHandler,
  manualOverrideHandler,
  updateListHandler,
} from '../controllers/lists.controller';
import { compareRateLimiter } from '../middlewares/rate-limit.middleware';
import { validate, validateQuery } from '../middlewares/validate.middleware';
import {
  compareRequestSchema,
  createListSchema,
  manualOverrideSchema,
  parseNaturalListSchema,
  registerVisitSchema,
  searchProductsQuerySchema,
  updateListSchema,
} from '../validations/compare.validation';

export const apiRouter = Router();

apiRouter.get('/supermarkets', listSupermarketsHandler);
apiRouter.get('/payment-methods', listPaymentMethodsHandler);
apiRouter.get('/offers', getOffersHandler);
apiRouter.get('/bank-promos', getBankPromosHandler);
apiRouter.get('/products/search', validateQuery(searchProductsQuerySchema), searchProductsHandler);
apiRouter.post('/compare', compareRateLimiter, validate(compareRequestSchema), compareHandler);
apiRouter.post('/compare/stream', compareRateLimiter, validate(compareRequestSchema), compareStreamHandler);
apiRouter.post('/sync', triggerSyncHandler);

apiRouter.get('/lists', getListsHandler);
apiRouter.post('/lists', validate(createListSchema), createListHandler);
apiRouter.put('/lists/:id', validate(updateListSchema), updateListHandler);
apiRouter.delete('/lists/:id', deleteListHandler);

apiRouter.post('/matches/override', validate(manualOverrideSchema), manualOverrideHandler);
apiRouter.post('/lists/parse-text', validate(parseNaturalListSchema), parseNaturalListHandler);
apiRouter.post('/metrics/visit', validate(registerVisitSchema), registerVisitHandler);
apiRouter.get('/metrics/visitors', getVisitorsCountHandler);
