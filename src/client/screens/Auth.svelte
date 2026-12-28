<script lang="ts">
  import Character from '../components/Character.svelte';
  import { api } from '../lib/api';
  import { app, guessDeviceName } from '../lib/app.svelte';
  import { progress } from '../lib/progress.svelte';
  import { SND } from '../lib/sound';

  const creating = $derived(app.phase === 'crear');
  let code = $state('');
  let again = $state('');
  let setupKey = $state('');
  let show = $state(false);
  let error = $state('');
  let busy = $state(false);
  let el = $state<HTMLSpanElement | null>(null);

  const tooShort = $derived(code.length > 0 && code.length < 8);
  const mismatch = $derived(creating && again.length > 0 && again !== code);
  const ready = $derived(code.length >= 8 && (!creating || (again === code && (!app.status?.setupNeedsKey || setupKey.length > 0))));

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (busy || !ready) return;
    busy = true;
    error = '';
    try {
      const body = { code, deviceId: progress.deviceId, deviceName: guessDeviceName(), ...(creating && setupKey ? { setupKey } : {}) };
      const r = await api.post<{ userId: string }>(creating ? '/api/setup' : '/api/login', body);
      SND.ok();
      code = again = setupKey = '';
      await app.signedIn(r.userId);
      app.notify(creating ? 'Listo. Tu código quedó guardado. Úsalo para entrar desde cualquier aparato.' : '¡De vuelta! Bajando tu progreso…');
    } catch (err) {
      SND.bad();
      el?.classList.add('sad');
      setTimeout(() => el?.classList.remove('sad'), 1600);
      const e2 = err as { status?: number; message: string };
      error = e2.status === 0 ? 'No hay conexión. Para entrar la primera vez en este aparato hace falta internet.' : e2.message;
    } finally {
      busy = false;
    }
  }
</script>

<main class="page auth">
  <div class="body">
    <div class="hero rise">
      <Character id="chispa" size={110} bind:el />
      <h1>{creating ? 'Hola. Crea tu código' : 'Entra a Triolingo'}</h1>
      <p class="lede">
        {#if creating}
          Triolingo es solo tuyo. Elige un código de seguridad: con él entras desde el teléfono, el notebook o donde estudies, y tu progreso se junta solo.
        {:else}
          Escribe tu código de seguridad. Este aparato lo recordará, así que no te lo volveré a pedir.
        {/if}
      </p>
    </div>
    <form class="card form rise" onsubmit={submit}>
      <input type="text" name="username" autocomplete="username" value="puente" hidden readonly />
      <label class="field">
        <span>{creating ? 'Tu código (8 caracteres o más)' : 'Código de seguridad'}</span>
        <input class="input" type={show ? 'text' : 'password'} name="password" autocomplete={creating ? 'new-password' : 'current-password'} bind:value={code} autocapitalize="off" spellcheck="false" required />
      </label>
      {#if creating}
        <label class="field">
          <span>Escríbelo otra vez</span>
          <input class="input" type={show ? 'text' : 'password'} autocomplete="new-password" bind:value={again} autocapitalize="off" spellcheck="false" required />
        </label>
        {#if app.status?.setupNeedsKey}
          <label class="field">
            <span>Clave de instalación</span>
            <input class="input" type="password" autocomplete="off" bind:value={setupKey} />
            <small class="muted">Es el SETUP_CODE que pusiste en Cloudflare. Solo se pide esta vez.</small>
          </label>
        {/if}
      {/if}
      <label class="check"><input type="checkbox" bind:checked={show} /> Mostrar lo que escribo</label>
      <p class="error-text" role="alert">{error || (tooShort ? 'Le faltan caracteres: mínimo 8.' : mismatch ? 'Los dos no coinciden todavía.' : '')}</p>
      <button class="btn block" disabled={!ready || busy}>{busy ? 'Un segundo…' : creating ? 'Crear código y empezar' : 'Entrar'}</button>
      {#if creating}
        <p class="note">Guárdalo en tu gestor de contraseñas. Si lo olvidas, tu progreso sigue en los aparatos donde ya entraste y puedes cambiarlo desde ahí.</p>
      {/if}
    </form>
  </div>
</main>

<style>
  .auth .body { display: grid; align-content: center; gap: 18px; padding: 24px 20px calc(env(safe-area-inset-bottom) + 24px); }
  .hero { display: grid; justify-items: center; text-align: center; gap: 10px; }
  h1 { font-size: 34px; }
  .lede { margin: 0; max-width: 38ch; font-size: 17px; }
  .form { display: grid; gap: 14px; padding: 18px; animation-delay: 0.1s; }
  .check { display: flex; gap: 10px; align-items: center; min-height: 40px; font-size: 15px; }
  .check input { width: 20px; height: 20px; accent-color: var(--pen); }
  .note { margin: 0; font-size: 14px; color: var(--mute); }
</style>
