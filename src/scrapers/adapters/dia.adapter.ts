import { VtexBaseAdapter } from './vtex.base';

export class DiaAdapter extends VtexBaseAdapter {
  constructor() {
    super('DIA', 'Supermercados Día', 'https://diaonline.supermercadosdia.com.ar', 'Oferta online Día');
  }
}
