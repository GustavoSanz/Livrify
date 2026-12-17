import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonProgressBar,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  bookOutline,
  checkmarkOutline,
  cloudDownloadOutline,
  heartOutline,
  libraryOutline,
  logoGithub,
  openOutline,
  serverOutline,
  sparklesOutline,
  syncOutline,
  volumeHighOutline,
} from 'ionicons/icons';
import { ApiServidorService } from '../../../core/services/api-servidor.service';
import { AtualizacaoService } from '../../../core/services/atualizacao.service';
import { AudiolivroService } from '../../../core/services/audiolivro.service';
import { AuthService } from '../../../core/services/auth.service';
import { FeedbackService } from '../../../core/services/feedback.service';
import { LivrosService } from '../../../core/services/livros.service';
import { TextbookService } from '../../../core/services/textbook.service';

@Component({
  selector: 'app-perfil',
  templateUrl: 'perfil.page.html',
  styleUrl: 'perfil.page.scss',
  imports: [
    FormsModule,
    RouterLink,
    IonBackButton,
    IonButtons,
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonProgressBar,
    IonTitle,
    IonToolbar,
  ],
})
export class PerfilPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly feedback = inject(FeedbackService);
  private readonly livrosService = inject(LivrosService);
  private readonly textbookService = inject(TextbookService);
  protected readonly audiolivro = inject(AudiolivroService);
  protected readonly api = inject(ApiServidorService);
  protected readonly atualizacao = inject(AtualizacaoService);

  readonly utilizador = this.auth.utilizador;
  readonly modoServidor = this.auth.modoServidor;
  readonly urlServidor = signal('');
  readonly aSincronizar = signal(false);

  protected readonly creditos = [
    {
      nome: 'GustavoSanz / Livrify',
      descricao: 'Código-fonte da aplicação Livrify',
      url: 'https://github.com/GustavoSanz/Livrify',
      icone: 'logo-github',
    },
    {
      nome: 'GustavoSanz / Stopp-Store',
      descricao: 'Distribuição APK e atualizações automáticas',
      url: 'https://github.com/GustavoSanz/Stopp-Store',
      icone: 'logo-github',
    },
    {
      nome: 'EbookFoundation / free-programming-books',
      descricao: 'Livros gratuitos abertos de programação (PT/EN)',
      url: 'https://github.com/EbookFoundation/free-programming-books',
      icone: 'logo-github',
    },
    {
      nome: 'OHF-Voice / piper1-gpl',
      descricao: 'Motor neural de síntese de voz (Piper TTS)',
      url: 'https://github.com/OHF-Voice/piper1-gpl',
      icone: 'logo-github',
    },
    {
      nome: 'getbookshelves / free-ebooks',
      descricao: 'Diretório de fontes gratuitas de leitura',
      url: 'https://github.com/getbookshelves/free-ebooks',
      icone: 'logo-github',
    },
    {
      nome: 'Project Gutenberg & Gutendex',
      descricao: 'Livros completos em domínio público',
      url: 'https://www.gutenberg.org',
      icone: 'book-outline',
    },
    {
      nome: 'Open Library & Internet Archive',
      descricao: 'Catálogo e obras Creative Commons',
      url: 'https://openlibrary.org',
      icone: 'library-outline',
    },
  ];

  constructor() {
    addIcons({
      sparklesOutline,
      volumeHighOutline,
      checkmarkOutline,
      cloudDownloadOutline,
      serverOutline,
      syncOutline,
      heartOutline,
      logoGithub,
      openOutline,
      bookOutline,
      libraryOutline,
    });
  }

  async ionViewWillEnter(): Promise<void> {
    await Promise.all([
      this.audiolivro.carregarConfig(),
      this.api.iniciar(),
      this.atualizacao.carregarVersaoAtual(),
    ]);
    this.urlServidor.set(this.api.urlPersonalizado() || this.api.urlAtivo());
  }

  async testarVoz(): Promise<void> {
    try {
      await this.audiolivro.ouvirAmostra();
    } catch {
      await this.feedback.erro('Não foi possível reproduzir a amostra.');
    }
  }

  async guardarETestarServidor(): Promise<void> {
    await this.api.definirUrl(this.urlServidor());
    if (this.api.postgresLigado()) {
      await this.feedback.sucesso('PostgreSQL ligado com sucesso!');
    } else {
      await this.feedback.erro(
        this.api.erroLigacao() || 'Não foi possível ligar ao PostgreSQL.',
      );
    }
  }

  async sincronizarAgora(): Promise<void> {
    if (!this.modoServidor()) {
      await this.feedback.erro(
        'Inicia sessão com uma conta do PostgreSQL (não demo) para sincronizar.',
      );
      return;
    }

    this.aSincronizar.set(true);
    try {
      await Promise.all([
        this.livrosService.carregar(true),
        this.textbookService.carregar(true),
      ]);
      await this.feedback.sucesso('Biblioteca e TextBook sincronizados com o PostgreSQL!');
    } catch {
      await this.feedback.erro('Falha ao sincronizar com o servidor PostgreSQL.');
    } finally {
      this.aSincronizar.set(false);
    }
  }

  async terminarSessao(): Promise<void> {
    await this.auth.sair();
    await this.router.navigateByUrl('/boas-vindas', { replaceUrl: true });
  }

  async abrirLinkCredito(url: string): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      await Browser.open({ url });
    } else {
      window.open(url, '_blank', 'noopener');
    }
  }
}
