import { VtexBaseAdapter } from './vtex.base';

export class CarrefourAdapter extends VtexBaseAdapter {
  constructor() {
    super('CARREFOUR', 'Carrefour', 'https://www.carrefour.com.ar', 'Oferta Carrefour');
  }
}
