import { VtexBaseAdapter } from './vtex.base';

export class VeaAdapter extends VtexBaseAdapter {
  constructor() {
    super('VEA', 'Vea', 'https://www.vea.com.ar', 'Oferta Vea');
  }
}
