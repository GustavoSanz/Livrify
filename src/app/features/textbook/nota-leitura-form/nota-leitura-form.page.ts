import { Component, computed, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonInput,
  IonNote,
  IonSelect,
  IonSelectOption,
  IonTextarea,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import {
  CORES_CANETA_DESENHO,
  PadDesenhoComponent,
} from '../../../core/components/pad-desenho/pad-desenho.component';
import { TipoNotaLeitura } from '../../../core/models/textbook.model';
import { FeedbackService } from '../../../core/services/feedback.service';
import { LivrosService } from '../../../core/services/livros.service';
import { TextbookService } from '../../../core/services/textbook.service';
import { mensagemErro } from '../../../core/utils/mensagens-validacao';

@Component({
  selector: 'app-nota-leitura-form',
  templateUrl: 'nota-leitura-form.page.html',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    PadDesenhoComponent,
    IonBackButton,
    IonButton,
    IonButtons,
    IonContent,
    IonHeader,
    IonInput,
    IonNote,
    IonSelect,
    IonSelectOption,
    IonTextarea,
    IonTitle,
    IonToolbar,
  ],
})
export class NotaLeituraFormPage {
  private readonly fb = inject(FormBuilder);
  private readonly livrosService = inject(LivrosService);
  private readonly textbookService = inject(TextbookService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly id = input<string>();
  readonly livroId = input<string>();
  readonly emEdicao = computed(() => Boolean(this.id()));
  readonly livros = this.livrosService.livros;
  readonly modoNota = signal<'type' | 'draw'>('type');
  readonly desenhoDataUrl = signal<string | undefined>(undefined);
  readonly corCaneta = signal<string>(CORES_CANETA_DESENHO[0].hex);

  readonly formulario = this.fb.nonNullable.group({
    livroId: ['', [Validators.required]],
    tipo: ['destaque' as TipoNotaLeitura, [Validators.required]],
    citacao: ['', [Validators.required, Validators.minLength(5), Validators.pattern(/\S/)]],
    comentario: ['', [Validators.maxLength(300)]],
    tagsTexto: ['#citação', [Validators.maxLength(80)]],
  });

  async ionViewWillEnter(): Promise<void> {
    await this.livrosService.carregar();
    await this.textbookService.carregar();

    const notaId = this.id();
    if (notaId) {
      const existente = this.textbookService.obterPorId(notaId);
      if (existente) {
        this.desenhoDataUrl.set(existente.desenhoDataUrl);
        this.modoNota.set(existente.desenhoDataUrl ? 'draw' : 'type');
        this.formulario.setValue({
          livroId: existente.livroId,
          tipo: existente.tipo,
          citacao: existente.citacao,
          comentario: existente.comentario,
          tagsTexto: existente.tags.join(', '),
        });
        return;
      }
    } else {
      this.desenhoDataUrl.set(undefined);
      this.modoNota.set('type');
    }

    const livroPreSelecionado = this.livroId() || this.livros()[0]?.id || '';
    if (livroPreSelecionado) {
      this.formulario.patchValue({ livroId: livroPreSelecionado });
    }
  }

  erro(campo: 'livroId' | 'citacao' | 'comentario' | 'tagsTexto'): string {
    const nomes = {
      livroId: 'Livro',
      citacao: 'Citação ou nota',
      comentario: 'Comentário',
      tagsTexto: 'Tags',
    };
    return mensagemErro(this.formulario.controls[campo], nomes[campo]);
  }

  async guardar(): Promise<void> {
    const desenho = this.desenhoDataUrl();
    if (desenho && this.formulario.controls.citacao.value.trim().length < 5) {
      const livroPrev = this.livrosService.obterPorId(this.formulario.controls.livroId.value);
      this.formulario.patchValue({
        citacao: livroPrev ? `Desenho livre · ${livroPrev.titulo}` : 'Desenho livre no TextBook',
      });
    }

    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }

    const valores = this.formulario.getRawValue();
    const livro = this.livrosService.obterPorId(valores.livroId);
    if (!livro) {
      await this.feedback.erro('Seleciona um livro válido.');
      return;
    }

    const dadosNota = {
      ...valores,
      tipo: desenho ? ('nota' as TipoNotaLeitura) : valores.tipo,
      desenhoDataUrl: desenho,
    };

    try {
      const notaId = this.id();
      if (notaId) {
        await this.textbookService.atualizar(notaId, dadosNota, livro);
        await this.feedback.sucesso('Anotação atualizada!');
      } else {
        await this.textbookService.criar(dadosNota, livro);
        await this.feedback.sucesso('Anotação guardada no TextBook!');
      }
      await this.router.navigateByUrl('/tabs/textbook', { replaceUrl: true });
    } catch {
      await this.feedback.erro('Não foi possível guardar a anotação.');
    }
  }
}
