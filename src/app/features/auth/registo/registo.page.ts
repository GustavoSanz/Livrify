import { Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonContent, IonIcon, IonNote } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowBackOutline } from 'ionicons/icons';
import { AuthService } from '../../../core/services/auth.service';
import { FeedbackService } from '../../../core/services/feedback.service';
import { mensagemErro } from '../../../core/utils/mensagens-validacao';

function validarSenhasIguais(grupo: AbstractControl): ValidationErrors | null {
  const password = grupo.get('password')?.value;
  const confirm = grupo.get('confirmPassword')?.value;
  if (!confirm || password === confirm) {
    return null;
  }
  return { senhasDiferentes: true };
}

@Component({
  selector: 'app-registo',
  templateUrl: 'registo.page.html',
  imports: [ReactiveFormsModule, RouterLink, IonContent, IonIcon, IonNote],
})
export class RegistoPage {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly aRegistar = signal(false);

  readonly formulario = this.fb.nonNullable.group(
    {
      nome: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(40)]],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(6)]],
      confirmPassword: ['', [Validators.required]],
    },
    { validators: validarSenhasIguais },
  );

  constructor() {
    addIcons({ arrowBackOutline });
  }

  erro(campo: 'nome' | 'email' | 'password' | 'confirmPassword'): string {
    if (
      campo === 'confirmPassword' &&
      this.formulario.controls.confirmPassword.touched &&
      this.formulario.hasError('senhasDiferentes')
    ) {
      return 'As palavras-passe não coincidem.';
    }
    const nomes = {
      nome: 'User name',
      email: 'Email',
      password: 'Password',
      confirmPassword: 'Confirm Password',
    };
    return mensagemErro(this.formulario.controls[campo], nomes[campo]);
  }

  async registar(): Promise<void> {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }

    const { nome, email, password } = this.formulario.getRawValue();
    this.aRegistar.set(true);
    try {
      await this.auth.registar(nome, email, password);
      await this.feedback.sucesso('Conta criada com sucesso.');
      await this.router.navigateByUrl('/tabs', { replaceUrl: true });
    } catch (e) {
      await this.feedback.erro(e instanceof Error ? e.message : 'Não foi possível criar a conta.');
    } finally {
      this.aRegistar.set(false);
    }
  }
}
