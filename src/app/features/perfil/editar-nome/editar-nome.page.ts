import { Component, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonInput,
  IonNote,
  IonTitle,
  IonToolbar,
  NavController,
} from '@ionic/angular';
import { AuthService } from '../../../core/services/auth.service';
import { FeedbackService } from '../../../core/services/feedback.service';
import { mensagemErro } from '../../../core/utils/mensagens-validacao';

/**
 * Funcionalidade de referência, do ecrã até aos dados guardados:
 *  1. o formulário tem validação (nome obrigatório, entre 2 e 40 caracteres);
 *  2. ao guardar, a página pede ao AuthService para alterar o nome;
 *  3. o serviço grava-o no dispositivo, por isso continua lá depois de fechar a app;
 *  4. o utilizador recebe uma mensagem de sucesso (ou de erro) e volta ao perfil.
 */
@Component({
  selector: 'app-editar-nome',
  templateUrl: 'editar-nome.page.html',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonInput,
    IonNote,
    IonTitle,
    IonToolbar,
  ],
})
export class EditarNomePage {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly feedback = inject(FeedbackService);
  private readonly navController = inject(NavController);

  readonly formulario = this.fb.nonNullable.group({
    nome: [
      this.auth.utilizador()?.nome ?? '',
      [Validators.required, Validators.minLength(2), Validators.maxLength(40), Validators.pattern(/\S/)],
    ],
  });

  erro(): string {
    return mensagemErro(this.formulario.controls.nome, 'Nome');
  }

  async guardar(): Promise<void> {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }

    try {
      await this.auth.atualizarNome(this.formulario.getRawValue().nome);
      await this.feedback.sucesso('Nome atualizado.');
      await this.navController.navigateBack('/perfil');
    } catch (e) {
      await this.feedback.erro(e instanceof Error ? e.message : 'Não foi possível guardar o nome.');
    }
  }
}
