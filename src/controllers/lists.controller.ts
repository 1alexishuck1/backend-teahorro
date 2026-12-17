import { NextFunction, Request, Response } from 'express';
import {
  createShoppingList,
  deleteShoppingList,
  getAllShoppingLists,
  saveManualMatchOverride,
  updateShoppingList,
} from '../services/lists.service';

export async function getListsHandler(_req: Request, res: Response, next: NextFunction) {
  try {
    const lists = await getAllShoppingLists();
    res.json({ success: true, data: lists });
  } catch (err) {
    next(err);
  }
}

export async function createListHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const { name, items } = req.body;
    const created = await createShoppingList(name, items);
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
}

export async function updateListHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    const updated = await updateShoppingList(id, req.body);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

export async function deleteListHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const id = String(req.params.id);
    await deleteShoppingList(id);
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
}

export async function manualOverrideHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const { query, supermarketCode, externalSku } = req.body;
    const saved = await saveManualMatchOverride(query, supermarketCode, externalSku);
    res.json({ success: true, data: saved });
  } catch (err) {
    next(err);
  }
}
