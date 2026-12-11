import type { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  {
    path: 'boas-vindas',
    loadComponent: () =>
      import('./features/onboarding/boas-vindas/boas-vindas.page').then((m) => m.BoasVindasPage),
  },
  {
    path: 'auth',
    loadComponent: () =>
      import('./features/auth/auth-hub/auth-hub.page').then((m) => m.AuthHubPage),
  },
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'registo',
    loadComponent: () => import('./features/auth/registo/registo.page').then((m) => m.RegistoPage),
  },
  {
    path: 'tabs',
    canActivate: [authGuard],
    loadComponent: () => import('./shell/tabs.page').then((m) => m.TabsPage),
    children: [
      {
        path: 'inicio',
        loadComponent: () => import('./features/inicio/inicio.page').then((m) => m.InicioPage),
      },
      {
        path: 'library',
        loadComponent: () =>
          import('./features/biblioteca/library/library.page').then((m) => m.LibraryPage),
      },
      {
        path: 'textbook',
        loadComponent: () =>
          import('./features/textbook/textbook/textbook.page').then((m) => m.TextbookPage),
      },
      { path: '', redirectTo: 'inicio', pathMatch: 'full' },
    ],
  },
  {
    path: 'autores',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/biblioteca/autores/autores.page').then((m) => m.AutoresPage),
  },
  {
    path: 'autores/:autor',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/biblioteca/autor-livros/autor-livros.page').then((m) => m.AutorLivrosPage),
  },
  {
    path: 'livro/:id',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/biblioteca/livro-detalhe/livro-detalhe.page').then(
        (m) => m.LivroDetalhePage,
      ),
  },
  {
    path: 'ler/:id',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/biblioteca/leitor/leitor.page').then((m) => m.LeitorPage),
  },
  // Rotas fixas ('nova') vêm antes das que têm parâmetro (':id')
  {
    path: 'textbook/nova',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/textbook/nota-leitura-form/nota-leitura-form.page').then(
        (m) => m.NotaLeituraFormPage,
      ),
  },
  {
    path: 'textbook/:id/editar',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/textbook/nota-leitura-form/nota-leitura-form.page').then(
        (m) => m.NotaLeituraFormPage,
      ),
  },
  {
    path: 'perfil',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/perfil/perfil/perfil.page').then((m) => m.PerfilPage),
  },
  {
    path: 'editar-nome',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/perfil/editar-nome/editar-nome.page').then((m) => m.EditarNomePage),
  },
  { path: '', redirectTo: 'tabs', pathMatch: 'full' },
  { path: '**', redirectTo: 'tabs' },
];
