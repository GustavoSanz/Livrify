import { Injectable, inject, signal } from '@angular/core';
import { Capacitor, CapacitorHttp, PluginListenerHandle, registerPlugin } from '@capacitor/core';
import { AlertController } from '@ionic/angular';
import { ApiServidorService } from './api-servidor.service';
import { FeedbackService } from './feedback.service';
import { fetchComTimeout } from '../utils/http-compat.util';

const PACKAGE_LIVRIFY = 'pt.livrify.virtualbooks.app';
const STOPP_STORE_URLS = [
  'https://bina-server.taila8ef3d.ts.net/stopp-store/store-version.json',
  'https://gustavosanz.github.io/Stopp-Store/store-version.json',
  'https://raw.githubusercontent.com/GustavoSanz/Stopp-Store/main/store-version.json',
];

export interface VersaoInstalada {
  versionCode: number;
  versionName: string;
}

export interface VersaoRemota {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  changelog: string[];
  obrigatoria: boolean;
  origem: 'stopp-store' | 'postgres';
}

interface AtualizadorLivrifyPlugin {
  obterVersaoAtual(): Promise<{
    versionCode: number;
    versionName: string;
    packageName: string;
  }>;
  instalarApk(opcoes: { url: string }): Promise<{
    precisaPermissao: boolean;
    iniciado: boolean;
  }>;
  addListener(
    eventName: 'progressoAtualizacao',
    listenerFunc: (dados: {
      percentagem: number;
      bytesDescarregados: number;
      totalBytes: number;
    }) => void,
  ): Promise<PluginListenerHandle>;
}

const AtualizadorLivrify = registerPlugin<AtualizadorLivrifyPlugin>('AtualizadorLivrify');

interface StoppStoreApp {
  id?: string;
  package_name?: string;
  version_code?: number;
  version_name?: string;
  apk_url?: string;
  download_url?: string;
  changelog?: string[];
  obrigatoria?: boolean;
}

interface StoppStoreJson {
  apps?: Record<string, StoppStoreApp>;
  catalog?: StoppStoreApp[];
}

interface RespostaApiVersao {
  disponivel?: boolean;
  versionCode?: number;
  versionName?: string;
  apkUrl?: string;
  changelog?: string[];
  obrigatoria?: boolean;
  origem?: 'stopp-store' | 'postgres';
}

@Injectable({ providedIn: 'root' })
export class AtualizacaoService {
  private readonly api = inject(ApiServidorService);
  private readonly alertCtrl = inject(AlertController);
  private readonly feedback = inject(FeedbackService);

  private readonly versaoAtualSignal = signal<VersaoInstalada>({
    versionCode: 1,
    versionName: '1.0',
  });
  private readonly disponivelSignal = signal<VersaoRemota | null>(null);
  private readonly aVerificarSignal = signal(false);
  private readonly aDescarregarSignal = signal(false);
  private readonly progressoSignal = signal(0);

  readonly versaoAtual = this.versaoAtualSignal.asReadonly();
  readonly atualizacaoDisponivel = this.disponivelSignal.asReadonly();
  readonly aVerificar = this.aVerificarSignal.asReadonly();
  readonly aDescarregar = this.aDescarregarSignal.asReadonly();
  readonly progressoPercentagem = this.progressoSignal.asReadonly();

  private jaVerificouArranque = false;

  async carregarVersaoAtual(): Promise<VersaoInstalada> {
    if (Capacitor.isNativePlatform()) {
      try {
        const info = await AtualizadorLivrify.obterVersaoAtual();
        const atual = {
          versionCode: Number(info.versionCode || 1),
          versionName: info.versionName || '1.0',
        };
        this.versaoAtualSignal.set(atual);
        return atual;
      } catch {
        // Fallback se ainda não recompilou o código nativo
      }
    }
    return this.versaoAtualSignal();
  }

  async verificarNoArranque(): Promise<void> {
    if (this.jaVerificouArranque) {
      return;
    }
    this.jaVerificouArranque = true;

    const nova = await this.procurarAtualizacao(true);
    if (nova) {
      await this.mostrarAlertaAtualizacao(nova);
    }
  }

  async procurarAtualizacao(silencioso = false): Promise<VersaoRemota | null> {
    this.aVerificarSignal.set(true);
    try {
      const atual = await this.carregarVersaoAtual();
      const [viaStore, viaApi] = await Promise.all([
        this.consultarStoppStore(),
        this.consultarServidorPostgres(),
      ]);

      const candidatas = [viaStore, viaApi].filter(
        (v): v is VersaoRemota => v !== null && Boolean(v.apkUrl),
      );
      candidatas.sort((a, b) => b.versionCode - a.versionCode);
      const melhor = candidatas[0] ?? null;

      if (melhor && melhor.versionCode > atual.versionCode) {
        this.disponivelSignal.set(melhor);
        if (!silencioso) {
          await this.mostrarAlertaAtualizacao(melhor);
        }
        return melhor;
      }

      this.disponivelSignal.set(null);
      if (!silencioso) {
        await this.feedback.sucesso(`Já tens a versão mais recente (v${atual.versionName}).`);
      }
      return null;
    } catch {
      if (!silencioso) {
        await this.feedback.erro('Não foi possível verificar atualizações agora.');
      }
      return null;
    } finally {
      this.aVerificarSignal.set(false);
    }
  }

  async instalarAtualizacao(alvo?: VersaoRemota): Promise<void> {
    const versao = alvo ?? this.disponivelSignal();
    if (!versao?.apkUrl) {
      return;
    }

    if (!Capacitor.isNativePlatform()) {
      window.open(versao.apkUrl, '_blank', 'noopener');
      return;
    }

    this.aDescarregarSignal.set(true);
    this.progressoSignal.set(0);

    let listener: PluginListenerHandle | null = null;
    try {
      listener = await AtualizadorLivrify.addListener('progressoAtualizacao', (dados) => {
        if (dados.percentagem >= 0) {
          this.progressoSignal.set(dados.percentagem);
        }
      });

      const res = await AtualizadorLivrify.instalarApk({ url: versao.apkUrl });
      if (res.precisaPermissao) {
        const aviso = await this.alertCtrl.create({
          header: 'Permissão necessária',
          message:
            'Ativa "Permitir desta fonte" nas definições do Android e volta a tocar em "Atualizar agora".',
          cssClass: 'livrify-alerta livrify-alerta-aviso',
          buttons: [{ text: 'OK', cssClass: 'livrify-btn-primario' }],
        });
        await aviso.present();
      }
    } catch (erro) {
      await this.feedback.erro(
        erro instanceof Error ? erro.message : 'Erro ao descarregar a atualização.',
      );
    } finally {
      this.aDescarregarSignal.set(false);
      if (listener) {
        await listener.remove().catch(() => undefined);
      }
    }
  }

  private async mostrarAlertaAtualizacao(versao: VersaoRemota): Promise<void> {
    const novidades =
      versao.changelog.length > 0
        ? versao.changelog.map((linha) => `• ${linha}`).join('\n')
        : 'Melhorias gerais e correções na Livrify.';

    const botoes = versao.obrigatoria
      ? [
          {
            text: 'Atualizar agora',
            cssClass: 'livrify-btn-primario',
            handler: () => {
              void this.instalarAtualizacao(versao);
            },
          },
        ]
      : [
          { text: 'Mais tarde', role: 'cancel' },
          {
            text: 'Atualizar agora',
            cssClass: 'livrify-btn-primario',
            handler: () => {
              void this.instalarAtualizacao(versao);
            },
          },
        ];

    const alerta = await this.alertCtrl.create({
      header: `Nova versão v${versao.versionName}`,
      subHeader: versao.origem === 'stopp-store' ? 'Disponível na Stopp Store' : 'Atualização Livrify',
      message: novidades,
      cssClass: 'livrify-alerta livrify-alerta-aviso',
      backdropDismiss: !versao.obrigatoria,
      buttons: botoes,
    });
    await alerta.present();
  }

  private async consultarStoppStore(): Promise<VersaoRemota | null> {
    for (const base of STOPP_STORE_URLS) {
      const url = `${base}?t=${Date.now()}`;
      try {
        let json: StoppStoreJson | null = null;
        if (Capacitor.isNativePlatform()) {
          const res = await CapacitorHttp.get({
            url,
            connectTimeout: 6000,
            readTimeout: 8000,
          });
          if (res.status >= 200 && res.status < 300) {
            json = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as StoppStoreJson;
          }
        } else {
          const res = await fetchComTimeout(url, {}, 5000);
          if (res.ok) {
            json = (await res.json()) as StoppStoreJson;
          }
        }

        if (!json) continue;
        const app =
          json.apps?.[PACKAGE_LIVRIFY] ??
          json.catalog?.find(
            (item) => item.package_name === PACKAGE_LIVRIFY || item.id === 'livrify',
          );

        const apkUrl = String(app?.apk_url || app?.download_url || '').trim();
        if (app?.version_code && apkUrl) {
          return {
            versionCode: Number(app.version_code),
            versionName: String(app.version_name || '1.0'),
            apkUrl,
            changelog: Array.isArray(app.changelog) ? app.changelog : [],
            obrigatoria: Boolean(app.obrigatoria),
            origem: 'stopp-store',
          };
        }
      } catch {
        // Tenta próximo espelho da Stopp Store
      }
    }
    return null;
  }

  private async consultarServidorPostgres(): Promise<VersaoRemota | null> {
    try {
      const res = await this.api.pedido<RespostaApiVersao>('/api/atualizacoes/ultima', {
        timeoutMs: 4000,
      });
      if (!res.disponivel || !res.versionCode || !res.apkUrl) {
        return null;
      }
      return {
        versionCode: res.versionCode,
        versionName: res.versionName || '1.0',
        apkUrl: res.apkUrl,
        changelog: Array.isArray(res.changelog) ? res.changelog : [],
        obrigatoria: Boolean(res.obrigatoria),
        origem: res.origem ?? 'postgres',
      };
    } catch {
      return null;
    }
  }
}
