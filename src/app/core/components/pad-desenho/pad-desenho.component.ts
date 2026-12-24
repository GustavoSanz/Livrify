import {
  AfterViewInit,
  Component,
  ElementRef,
  effect,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  arrowUndoOutline,
  backspaceOutline,
  brushOutline,
  checkmarkOutline,
  trashOutline,
} from 'ionicons/icons';

export interface CorCanetaOpcao {
  nome: string;
  hex: string;
}

export const CORES_CANETA_DESENHO: readonly CorCanetaOpcao[] = [
  { nome: 'Azul', hex: '#1d63ff' },
  { nome: 'Amarelo', hex: '#eab308' },
  { nome: 'Carvão', hex: '#231d15' },
  { nome: 'Rosa', hex: '#d63a5a' },
  { nome: 'Verde', hex: '#2b9358' },
  { nome: 'Sépia', hex: '#9e6b2b' },
];

export const ESPESSURAS_CANETA: readonly { id: string; rotulo: string; px: number }[] = [
  { id: 'fina', rotulo: 'Traço fino', px: 4 },
  { id: 'media', rotulo: 'Traço médio', px: 7 },
  { id: 'larga', rotulo: 'Traço forte', px: 12 },
];

interface PontoCanvas {
  x: number;
  y: number;
}

const LARGURA_CANVAS = 720;
const ALTURA_CANVAS = 320;
const MAX_HISTORICO = 25;

@Component({
  selector: 'app-pad-desenho',
  templateUrl: 'pad-desenho.component.html',
  styleUrl: 'pad-desenho.component.scss',
  imports: [IonIcon],
})
export class PadDesenhoComponent implements AfterViewInit {
  private readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('telaDesenho');

  readonly desenhoInicial = input<string | undefined>(undefined);
  readonly corAtiva = input<string>('#1d63ff');
  readonly compact = input<boolean>(false);

  readonly corChange = output<string>();
  readonly desenhoChange = output<string | undefined>();

  protected readonly coresCaneta = CORES_CANETA_DESENHO;
  protected readonly espessuras = ESPESSURAS_CANETA;
  protected readonly larguraCanvas = LARGURA_CANVAS;
  protected readonly alturaCanvas = ALTURA_CANVAS;

  readonly ferramenta = signal<'caneta' | 'borracha'>('caneta');
  readonly espessuraPx = signal<number>(7);
  readonly temDesenho = signal(false);
  readonly podeDesfazer = signal(false);
  readonly estadoAcessivel = signal('');

  private ctx: CanvasRenderingContext2D | null = null;
  private historico: ImageData[] = [];
  private pointerAtivoId: number | null = null;
  private pontosTrazado: PontoCanvas[] = [];
  private moveuTrazado = false;
  private ultimoEmitido: string | undefined;
  private pronto = false;

  constructor() {
    addIcons({
      brushOutline,
      backspaceOutline,
      arrowUndoOutline,
      trashOutline,
      checkmarkOutline,
    });

    effect(() => {
      const externo = this.desenhoInicial();
      if (!this.pronto) return;
      if (externo === this.ultimoEmitido) return;
      this.carregarDesenhoExterno(externo);
    });
  }

  ngAfterViewInit(): void {
    const canvas = this.canvasRef()?.nativeElement;
    if (!canvas) return;
    this.ctx = canvas.getContext('2d', { willReadFrequently: true });
    this.pronto = true;
    const inicial = this.desenhoInicial();
    if (inicial) {
      this.carregarDesenhoExterno(inicial);
    }
  }

  selecionarCor(hex: string): void {
    this.ferramenta.set('caneta');
    this.corChange.emit(hex);
  }

  iniciarTrazado(ev: PointerEvent): void {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    const canvas = this.canvasRef()?.nativeElement;
    const ctx = this.ctx;
    if (!canvas || !ctx) return;

    ev.preventDefault();
    try {
      canvas.setPointerCapture(ev.pointerId);
    } catch {
      // Alguns ambientes sintéticos podem não suportar pointer capture
    }

    this.pointerAtivoId = ev.pointerId;
    this.moveuTrazado = false;
    this.empurrarSnapshot(ctx, canvas);

    const ponto = this.mapearPonto(ev, canvas);
    this.pontosTrazado = [ponto];
    this.configurarContexto(ctx);
  }

  moverTrazado(ev: PointerEvent): void {
    if (this.pointerAtivoId !== ev.pointerId) return;
    const canvas = this.canvasRef()?.nativeElement;
    const ctx = this.ctx;
    if (!canvas || !ctx) return;

    const ponto = this.mapearPonto(ev, canvas);
    const ultimo = this.pontosTrazado[this.pontosTrazado.length - 1];
    if (!ultimo) return;

    const dx = ponto.x - ultimo.x;
    const dy = ponto.y - ultimo.y;
    if (dx * dx + dy * dy < 1.5) return;

    this.moveuTrazado = true;
    this.pontosTrazado.push(ponto);
    this.configurarContexto(ctx);

    const len = this.pontosTrazado.length;
    ctx.beginPath();
    if (len === 2) {
      const mid = this.pontoMedio(this.pontosTrazado[0], this.pontosTrazado[1]);
      ctx.moveTo(this.pontosTrazado[0].x, this.pontosTrazado[0].y);
      ctx.lineTo(mid.x, mid.y);
    } else {
      const p0 = this.pontosTrazado[len - 3];
      const p1 = this.pontosTrazado[len - 2];
      const p2 = this.pontosTrazado[len - 1];
      const mid1 = this.pontoMedio(p0, p1);
      const mid2 = this.pontoMedio(p1, p2);
      ctx.moveTo(mid1.x, mid1.y);
      ctx.quadraticCurveTo(p1.x, p1.y, mid2.x, mid2.y);
    }
    ctx.stroke();
  }

  terminarTrazado(ev: PointerEvent): void {
    if (this.pointerAtivoId !== ev.pointerId) return;
    const canvas = this.canvasRef()?.nativeElement;
    const ctx = this.ctx;
    if (canvas && ctx) {
      this.configurarContexto(ctx);
      if (!this.moveuTrazado && this.pontosTrazado.length === 1) {
        const p = this.pontosTrazado[0];
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x + 0.01, p.y + 0.01);
        ctx.stroke();
      } else if (this.pontosTrazado.length >= 2) {
        const penultimo = this.pontosTrazado[this.pontosTrazado.length - 2];
        const ultimo = this.pontosTrazado[this.pontosTrazado.length - 1];
        const mid = this.pontoMedio(penultimo, ultimo);
        ctx.beginPath();
        ctx.moveTo(mid.x, mid.y);
        ctx.lineTo(ultimo.x, ultimo.y);
        ctx.stroke();
      }

      try {
        if (canvas.hasPointerCapture(ev.pointerId)) {
          canvas.releasePointerCapture(ev.pointerId);
        }
      } catch {
        // Ignorar caso já tenha sido libertado
      }
      this.sincronizarSaida(ctx, canvas);
    }

    this.pointerAtivoId = null;
    this.pontosTrazado = [];
    this.moveuTrazado = false;
  }

  desfazer(): void {
    if (!this.podeDesfazer()) return;
    const canvas = this.canvasRef()?.nativeElement;
    const ctx = this.ctx;
    if (!canvas || !ctx) return;

    const anterior = this.historico.pop();
    if (!anterior) return;
    ctx.globalCompositeOperation = 'source-over';
    ctx.putImageData(anterior, 0, 0);
    this.podeDesfazer.set(this.historico.length > 0);
    this.sincronizarSaida(ctx, canvas);
    this.estadoAcessivel.set('Último traço desfeito.');
  }

  limpar(): void {
    if (!this.temDesenho()) return;
    const canvas = this.canvasRef()?.nativeElement;
    const ctx = this.ctx;
    if (!canvas || !ctx) return;

    this.empurrarSnapshot(ctx, canvas);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    this.sincronizarSaida(ctx, canvas);
    this.estadoAcessivel.set('Tela de desenho limpa.');
  }

  aoPressionarTecla(ev: KeyboardEvent): void {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      this.desfazer();
    }
  }

  private empurrarSnapshot(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
    try {
      const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
      this.historico.push(snap);
      if (this.historico.length > MAX_HISTORICO) {
        this.historico.shift();
      }
      this.podeDesfazer.set(true);
    } catch {
      // Caso o canvas esteja bloqueado
    }
  }

  private configurarContexto(ctx: CanvasRenderingContext2D): void {
    const apagar = this.ferramenta() === 'borracha';
    ctx.globalCompositeOperation = apagar ? 'destination-out' : 'source-over';
    ctx.strokeStyle = this.corAtiva();
    ctx.lineWidth = apagar ? this.espessuraPx() * 2.4 : this.espessuraPx();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }

  private mapearPonto(ev: PointerEvent, canvas: HTMLCanvasElement): PontoCanvas {
    const rect = canvas.getBoundingClientRect();
    const escalaX = rect.width > 0 ? canvas.width / rect.width : 1;
    const escalaY = rect.height > 0 ? canvas.height / rect.height : 1;
    return {
      x: Math.max(0, Math.min(canvas.width, (ev.clientX - rect.left) * escalaX)),
      y: Math.max(0, Math.min(canvas.height, (ev.clientY - rect.top) * escalaY)),
    };
  }

  private pontoMedio(a: PontoCanvas, b: PontoCanvas): PontoCanvas {
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  }

  private sincronizarSaida(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
    const possuiTinta = this.verificarTinta(ctx, canvas);
    this.temDesenho.set(possuiTinta);
    const proximo = possuiTinta ? canvas.toDataURL('image/png') : undefined;
    this.ultimoEmitido = proximo;
    this.desenhoChange.emit(proximo);
  }

  private verificarTinta(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): boolean {
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 3; i < data.length; i += 16) {
      if (data[i] > 8) return true;
    }
    return false;
  }

  private carregarDesenhoExterno(url: string | undefined): void {
    const canvas = this.canvasRef()?.nativeElement;
    const ctx = this.ctx;
    if (!canvas || !ctx) return;

    this.historico = [];
    this.podeDesfazer.set(false);
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!url) {
      this.ultimoEmitido = undefined;
      this.temDesenho.set(false);
      return;
    }

    const img = new Image();
    img.onload = () => {
      if (!this.ctx) return;
      this.ctx.globalCompositeOperation = 'source-over';
      this.ctx.clearRect(0, 0, canvas.width, canvas.height);
      this.ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      this.ultimoEmitido = url;
      this.temDesenho.set(true);
    };
    img.src = url;
  }
}
