package pt.livrify.virtualbooks.app;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "AtualizadorLivrify")
public class AtualizadorPlugin extends Plugin {
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void obterVersaoAtual(PluginCall call) {
        try {
            Context context = getContext();
            PackageInfo info = obterPackageInfo(context);
            long versionCode = PackageInfoCompat.getLongVersionCode(info);

            JSObject ret = new JSObject();
            ret.put("versionCode", versionCode);
            ret.put("versionName", info.versionName != null ? info.versionName : "1.0");
            ret.put("packageName", context.getPackageName());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Não foi possível ler a versão instalada.", e);
        }
    }

    @PluginMethod
    public void instalarApk(PluginCall call) {
        String apkUrl = call.getString("url", "").trim();
        if (!apkUrl.startsWith("http://") && !apkUrl.startsWith("https://")) {
            call.reject("URL do APK inválido.");
            return;
        }

        Context context = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            && !context.getPackageManager().canRequestPackageInstalls()) {
            Intent settingsIntent = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + context.getPackageName())
            );
            settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(settingsIntent);

            JSObject ret = new JSObject();
            ret.put("precisaPermissao", true);
            ret.put("iniciado", false);
            call.resolve(ret);
            return;
        }

        EXECUTOR.execute(() -> {
            HttpURLConnection conn = null;
            try {
                File pastaUpdates = new File(context.getCacheDir(), "updates");
                if (!pastaUpdates.exists() && !pastaUpdates.mkdirs()) {
                    throw new IllegalStateException("Falha ao criar pasta temporária.");
                }
                File apkFile = new File(pastaUpdates, "livrify-update.apk");

                conn = abrirComRedirects(apkUrl, 5);
                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    throw new IllegalStateException("Servidor devolveu HTTP " + status);
                }

                long totalBytes = conn.getContentLengthLong();
                long lidos = 0;
                int ultimaPercentagem = -1;

                try (
                    InputStream in = new BufferedInputStream(conn.getInputStream());
                    FileOutputStream out = new FileOutputStream(apkFile)
                ) {
                    byte[] buffer = new byte[16384];
                    int n;
                    while ((n = in.read(buffer)) != -1) {
                        out.write(buffer, 0, n);
                        lidos += n;

                        int percentagem = totalBytes > 0
                            ? (int) Math.min(100, (lidos * 100L) / totalBytes)
                            : -1;

                        if (percentagem != ultimaPercentagem && (percentagem % 2 == 0 || percentagem == 100 || percentagem < 0)) {
                            ultimaPercentagem = percentagem;
                            JSObject prog = new JSObject();
                            prog.put("percentagem", percentagem);
                            prog.put("bytesDescarregados", lidos);
                            prog.put("totalBytes", totalBytes);
                            notifyListeners("progressoAtualizacao", prog);
                        }
                    }
                    out.flush();
                }

                Uri apkUri = FileProvider.getUriForFile(
                    context,
                    context.getPackageName() + ".fileprovider",
                    apkFile
                );

                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);

                getActivity().runOnUiThread(() -> {
                    context.startActivity(installIntent);
                    JSObject ret = new JSObject();
                    ret.put("precisaPermissao", false);
                    ret.put("iniciado", true);
                    call.resolve(ret);
                });
            } catch (Exception e) {
                call.reject("Erro ao descarregar ou abrir APK: " + e.getMessage(), e);
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    private HttpURLConnection abrirComRedirects(String urlInicial, int maxRedirects) throws Exception {
        String atual = urlInicial;
        for (int i = 0; i <= maxRedirects; i++) {
            HttpURLConnection conn = (HttpURLConnection) URI.create(atual).toURL().openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(60000);
            conn.setRequestProperty("User-Agent", "Livrify-Updater/1.0");
            int code = conn.getResponseCode();

            if (code == HttpURLConnection.HTTP_MOVED_PERM
                || code == HttpURLConnection.HTTP_MOVED_TEMP
                || code == 307
                || code == 308) {
                String destino = conn.getHeaderField("Location");
                conn.disconnect();
                if (destino == null || destino.isEmpty()) {
                    throw new IllegalStateException("Redirect sem destino.");
                }
                atual = URI.create(atual).resolve(destino).toURL().toString();
                continue;
            }
            return conn;
        }
        throw new IllegalStateException("Demasiados redirecionamentos ao descarregar APK.");
    }

    @SuppressWarnings("deprecation")
    private PackageInfo obterPackageInfo(Context context) throws PackageManager.NameNotFoundException {
        PackageManager pm = context.getPackageManager();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return pm.getPackageInfo(context.getPackageName(), PackageManager.PackageInfoFlags.of(0));
        }
        return pm.getPackageInfo(context.getPackageName(), 0);
    }
}
