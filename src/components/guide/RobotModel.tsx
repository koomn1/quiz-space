import React, { useEffect, useRef, useState } from 'react';

/**
 * The app's one guide character: Quaternius' "Animated Robot" (CC0), unchanged, with its own baked clips.
 * Used by the tab guide and by the games hub card, so there is a single guide across the app.
 *
 * three.js and the model load lazily on first mount. Until they are ready, or if WebGL is not
 * available, the caller's children are shown instead (a flat fallback), so nothing waits on a download.
 */
export type RobotPose = 'idle' | 'wave' | 'yes' | 'thumbs' | 'dance' | 'no';

const CLIP: Record<RobotPose, string> = {
  idle: 'RobotArmature|Robot_Idle',
  wave: 'RobotArmature|Robot_Wave',
  yes: 'RobotArmature|Robot_Yes',
  thumbs: 'RobotArmature|Robot_ThumbsUp',
  dance: 'RobotArmature|Robot_Dance',
  no: 'RobotArmature|Robot_No',
};

export const GUIDE_ROBOT_URL = '/models/guide-robot.glb';

interface RobotModelProps {
  pose?: RobotPose;
  className?: string;
  /** Shown while loading and if the model cannot be shown. */
  fallback?: React.ReactNode;
}

export const RobotModel: React.FC<RobotModelProps> = ({ pose = 'idle', className = '', fallback = null }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const setPoseRef = useRef<((p: RobotPose) => void) | null>(null);
  const poseRef = useRef(pose);
  poseRef.current = pose;

  useEffect(() => {
    let disposed = false;
    let cleanup = () => {};

    (async () => {
      try {
        const [THREE, { GLTFLoader }] = await Promise.all([
          import('three'),
          import('three/examples/jsm/loaders/GLTFLoader.js'),
        ]);
        if (disposed || !hostRef.current) return;
        const host = hostRef.current;
        const width = host.clientWidth || 160;
        const height = host.clientHeight || 160;

        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setSize(width, height);
        renderer.domElement.style.width = '100%';
        renderer.domElement.style.height = '100%';
        renderer.domElement.setAttribute('aria-hidden', 'true');
        host.appendChild(renderer.domElement);

        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 100);
        scene.add(new THREE.HemisphereLight('#FCF6EE', '#007472', 1.6));
        const key = new THREE.DirectionalLight('#FFF4E6', 2.4);
        key.position.set(3, 5, 6);
        scene.add(key);
        const rim = new THREE.DirectionalLight('#2AC3BB', 1.8);
        rim.position.set(-5, 2, -4);
        scene.add(rim);

        const gltf = await new GLTFLoader().loadAsync(GUIDE_ROBOT_URL);
        if (disposed) {
          renderer.dispose();
          return;
        }
        const root = gltf.scene;
        scene.add(root);

        // Frame the whole figure whatever the model's units are.
        const box = new THREE.Box3().setFromObject(root);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const fit = Math.max(size.y, size.x * (height / width)) * 1.15;
        const dist = fit / 2 / Math.tan((camera.fov * Math.PI) / 360);
        camera.position.set(center.x, center.y + size.y * 0.04, center.z + dist + size.z / 2);
        camera.lookAt(center);

        const mixer = new THREE.AnimationMixer(root);
        const clips = new Map(gltf.animations.map((c) => [c.name, c]));
        let current: import('three').AnimationAction | null = null;
        const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

        const play = (p: RobotPose) => {
          const clip = clips.get(CLIP[p]) ?? clips.get(CLIP.idle);
          if (!clip) return;
          const next = mixer.clipAction(clip);
          const oneShot = p !== 'idle' && p !== 'dance';
          next.reset();
          next.setLoop(oneShot ? THREE.LoopOnce : THREE.LoopRepeat, oneShot ? 1 : Infinity);
          next.clampWhenFinished = oneShot;
          if (current && current !== next) next.crossFadeFrom(current, 0.25, false);
          next.play();
          current = next;
          if (oneShot) {
            const back = (e: { action: import('three').AnimationAction }) => {
              if (e.action !== next) return;
              mixer.removeEventListener('finished', back as never);
              if (!disposed) play('idle');
            };
            mixer.addEventListener('finished', back as never);
          }
        };

        const draw = () => renderer.render(scene, camera);
        const clock = new THREE.Clock();
        let raf = 0;
        let visible = true;
        const tick = () => {
          mixer.update(Math.min(clock.getDelta(), 0.05));
          draw();
          raf = visible && !document.hidden ? requestAnimationFrame(tick) : 0;
        };
        const start = () => {
          if (!raf && !reduceMotion) {
            clock.getDelta();
            raf = requestAnimationFrame(tick);
          }
        };

        play(poseRef.current);
        setPoseRef.current = (p) => {
          play(p);
          if (reduceMotion) {
            mixer.update(0.4);
            draw();
          }
        };
        if (reduceMotion) {
          mixer.update(0.4);
          draw();
        } else {
          start();
        }

        const io = typeof IntersectionObserver !== 'undefined'
          ? new IntersectionObserver((entries) => {
              visible = entries.some((e) => e.isIntersecting);
              if (visible) start();
            })
          : null;
        io?.observe(host);
        const onVisibility = () => { if (!document.hidden) start(); };
        document.addEventListener('visibilitychange', onVisibility);
        const onResize = () => {
          const w = host.clientWidth || width;
          const h = host.clientHeight || height;
          renderer.setSize(w, h);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          draw();
        };
        window.addEventListener('resize', onResize);

        setReady(true);

        cleanup = () => {
          cancelAnimationFrame(raf);
          io?.disconnect();
          document.removeEventListener('visibilitychange', onVisibility);
          window.removeEventListener('resize', onResize);
          mixer.stopAllAction();
          root.traverse((obj) => {
            const mesh = obj as import('three').Mesh;
            mesh.geometry?.dispose?.();
            const mat = mesh.material as import('three').Material | import('three').Material[] | undefined;
            (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((m) => m.dispose());
          });
          renderer.dispose();
          renderer.forceContextLoss();
          renderer.domElement.remove();
        };
      } catch (error) {
        console.warn('[QuizSpace] guide robot unavailable', error);
        if (!disposed) setFailed(true);
      }
    })();

    return () => {
      disposed = true;
      setPoseRef.current = null;
      cleanup();
    };
  }, []);

  useEffect(() => {
    setPoseRef.current?.(pose);
  }, [pose]);

  return (
    <div className={`relative ${className}`}>
      <div ref={hostRef} className="absolute inset-0" />
      {(!ready || failed) && <div className="absolute inset-0 flex items-center justify-center">{fallback}</div>}
    </div>
  );
};

export default RobotModel;
