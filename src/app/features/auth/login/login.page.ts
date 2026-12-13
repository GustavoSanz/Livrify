import { Component, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonButton, IonContent, IonIcon, IonInput, IonNote } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowBackOutline } from 'ionicons/icons';
import { ApiServidorService } from '../../../core/services/api-servidor.service';
import { AuthService } from '../../../core/services/auth.service';
import { FeedbackService } from '../../../core/services/feedback.service';
import { mensagemErro } from '../../../core/utils/mensagens-validacao';

@Component({
  selector: 'app-login',
  templateUrl: 'login.page.html',
  imports: [
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    IonButton,
    IonContent,
    IonIcon,
    IonInput,
    IonNote,
  ],
})
export class LoginPage {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);
  protected readonly api = inject(ApiServidorService);

  readonly mostrarConfigServidor = signal(false);
  readonly urlServidor = signal('');
  readonly aEntrarGoogle = signal(false);
  readonly aEntrar = signal(false);

  readonly formulario = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  constructor() {
    addIcons({ arrowBackOutline });
  }

  async ionViewWillEnter(): Promise<void> {
    await this.api.iniciar();
    this.urlServidor.set(this.api.urlPersonalizado() || this.api.urlAtivo());
  }

  erro(campo: 'email' | 'password'): string {
    return mensagemErro(this.formulario.controls[campo], campo === 'email' ? 'Email' : 'Password');
  }

  async guardarServidor(): Promise<void> {
    await this.api.definirUrl(this.urlServidor());
    if (this.api.postgresLigado()) {
      await this.feedback.sucesso('PostgreSQL ligado! Já podes entrar.');
      this.mostrarConfigServidor.set(false);
    } else {
      await this.feedback.erro(
        this.api.erroLigacao() || 'Servidor PostgreSQL não encontrado neste endereço.',
      );
    }
  }

  async entrar(): Promise<void> {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }

    const { email, password } = this.formulario.getRawValue();
    this.aEntrar.set(true);
    try {
      await this.auth.entrar(email, password);
      await this.router.navigateByUrl('/tabs', { replaceUrl: true });
    } catch (e) {
      await this.feedback.erro(e instanceof Error ? e.message : 'Não foi possível iniciar sessão.');
    } finally {
      this.aEntrar.set(false);
    }
  }

  async entrarComGoogle(): Promise<void> {
    this.aEntrarGoogle.set(true);
    try {
      const resultado = await this.auth.entrarComGoogle(({ email }) =>
        this.feedback.confirmar(
          `A conta Google ${email || 'selecionada'} ainda não tem registo na Livrify. Queres criar uma nova conta agora?`,
          'Criar conta',
          'Conta não encontrada',
        ),
      );
      if (resultado.status === 'cancelado') {
        return;
      }

      await this.feedback.sucesso(
        resultado.status === 'criada'
          ? 'Conta criada e sessão iniciada com Google!'
          : 'Sessão iniciada com Google!',
      );
      await this.router.navigateByUrl('/tabs', { replaceUrl: true });
    } catch (e) {
      await this.feedback.erro(
        e instanceof Error ? e.message : 'Não foi possível iniciar sessão com Google.',
      );
    } finally {
      this.aEntrarGoogle.set(false);
    }
  }

  async entrarDemo(): Promise<void> {
    this.formulario.setValue({ email: 'demo@ctesp.pt', password: 'demo1234' });
    await this.entrar();
  }
}
