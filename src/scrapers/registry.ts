import { CarrefourAdapter } from './adapters/carrefour.adapter';
import { CotoAdapter } from './adapters/coto.adapter';
import { DiaAdapter } from './adapters/dia.adapter';
import { VeaAdapter } from './adapters/vea.adapter';
import { SupermarketAdapter } from './core/types';

const adapters: SupermarketAdapter[] = [
  new CotoAdapter(),
  new DiaAdapter(),
  new CarrefourAdapter(),
  new VeaAdapter(),
];

const adapterMap = new Map<string, SupermarketAdapter>(
  adapters.map((adapter) => [adapter.code.toUpperCase(), adapter])
);

export function getSupermarketAdapter(code: string): SupermarketAdapter | undefined {
  return adapterMap.get(code.toUpperCase());
}

export function getAllAdapters(): SupermarketAdapter[] {
  return adapters;
}
