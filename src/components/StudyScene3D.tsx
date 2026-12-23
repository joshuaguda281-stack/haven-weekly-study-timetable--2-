/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Sparkles, BookOpen, CheckCircle2, RotateCcw, Eye, Play, Pause, Layers } from 'lucide-react';

interface StudyScene3DProps {
  sessions: any[];
  onToggleComplete: (id: string) => void;
  onSelectSession: (session: any) => void;
  studyStreak: number;
}

export default function StudyScene3D({ sessions, onToggleComplete, onSelectSession, studyStreak }: StudyScene3DProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const [selectedBlock, setSelectedBlock] = useState<any | null>(null);
  const [hudCollapsed, setHudCollapsed] = useState<boolean>(false);
  const [cameraMode, setCameraMode] = useState<'desk' | 'room' | 'matrix'>('desk');

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Software WebGL guard
    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    // Scene setup
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(isSoftwareGl ? 0xeef2ef : 0x121619);
    scene.fog = new THREE.FogExp2(isSoftwareGl ? 0xeef2ef : 0x121619, 0.025);

    const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 100);
    camera.position.set(0, 6, 12);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Controls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.05;
    controls.maxPolarAngle = Math.PI / 2 - 0.05;
    controls.minDistance = 4;
    controls.maxDistance = 25;

    // Studio lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7);
    scene.add(ambientLight);

    const dirLight = new THREE.DirectionalLight(0xfff5e6, 1.5);
    dirLight.position.set(6, 10, 5);
    dirLight.castShadow = !isSoftwareGl;
    if (dirLight.castShadow) {
      dirLight.shadow.mapSize.width = 1024;
      dirLight.shadow.mapSize.height = 1024;
      dirLight.shadow.bias = -0.0005;
    }
    scene.add(dirLight);

    const hemiLight = new THREE.HemisphereLight(0xdde2df, 0x3c5a6e, 0.6);
    scene.add(hemiLight);

    // Environment map
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    // Floor / Study Room Base
    const floorGeo = new THREE.PlaneGeometry(30, 30);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x222a30,
      roughness: 0.8,
      metalness: 0.1,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    // Study Desk
    const deskGroup = new THREE.Group();
    
    // Desktop top
    const topGeo = new THREE.BoxGeometry(6, 0.2, 3);
    const topMat = new THREE.MeshStandardMaterial({ color: 0x3c5a6e, roughness: 0.3, metalness: 0.2 });
    const deskTop = new THREE.Mesh(topGeo, topMat);
    deskTop.position.y = 2.5;
    deskTop.castShadow = true;
    deskTop.receiveShadow = true;
    deskGroup.add(deskTop);

    // Desk legs
    const legGeo = new THREE.CylinderGeometry(0.1, 0.1, 2.5);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1f292e, roughness: 0.5, metalness: 0.6 });
    [-2.7, 2.7].forEach(x => {
      [-1.3, 1.3].forEach(z => {
        const leg = new THREE.Mesh(legGeo, legMat);
        leg.position.set(x, 1.25, z);
        leg.castShadow = true;
        deskGroup.add(leg);
      });
    });

    scene.add(deskGroup);

    // 3D Study Blocks (Representing Study Sessions)
    const blockMeshes: { mesh: THREE.Mesh; session: any }[] = [];
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    
    sessions.forEach((s, idx) => {
      const dayIdx = days.indexOf(s.day);
      const x = (dayIdx - 3) * 0.85;
      const z = s.slotId === 'morning' ? -0.8 : s.slotId === 'afternoon' ? 0 : 0.8;
      
      const blockGeo = new THREE.BoxGeometry(0.7, 0.6, 0.7);
      const color = s.completed ? 0x5f7c63 : s.courseId === 'cisco' ? 0x93463d : s.courseId === 'ai' ? 0x475b78 : 0x3c5a6e;
      const blockMat = new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.2,
        metalness: 0.3,
        clearcoat: 0.5,
        transmission: 0.1,
      });

      const block = new THREE.Mesh(blockGeo, blockMat);
      block.position.set(x, 2.8 + (s.completed ? 0.1 : 0), z);
      block.castShadow = true;
      block.receiveShadow = true;
      block.userData = { session: s };
      scene.add(block);
      blockMeshes.push({ mesh: block, session: s });
    });

    // Glowing Study Streak Crystal / Flame in center
    const crystalGeo = new THREE.OctahedronGeometry(0.5);
    const crystalMat = new THREE.MeshPhysicalMaterial({
      color: 0xa8694a,
      roughness: 0.1,
      metalness: 0.9,
      transmission: 0.8,
      ior: 2.4,
      emissive: 0xa8694a,
      emissiveIntensity: 0.5,
    });
    const crystal = new THREE.Mesh(crystalGeo, crystalMat);
    crystal.position.set(0, 3.5, -1);
    scene.add(crystal);

    // Raycasting for clicking 3D blocks
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const onClick = (event: MouseEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      const intersects = raycaster.intersectObjects(blockMeshes.map(b => b.mesh));

      if (intersects.length > 0) {
        const hit = intersects[0].object as THREE.Mesh;
        const sessionData = hit.userData.session;
        setSelectedBlock(sessionData);
        onSelectSession(sessionData);
      }
    };

    renderer.domElement.addEventListener('click', onClick);

    // Resize handler
    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    // Animation Loop
    let animationFrameId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      const dt = clock.getDelta();

      // Rotate crystal
      crystal.rotation.y += dt * 1.5;
      crystal.position.y = 3.5 + Math.sin(clock.getElapsedTime() * 3) * 0.1;

      // Camera transitions
      if (cameraMode === 'desk') {
        camera.position.lerp(new THREE.Vector3(0, 5, 8), 0.05);
        controls.target.lerp(new THREE.Vector3(0, 2.5, 0), 0.05);
      } else if (cameraMode === 'room') {
        camera.position.lerp(new THREE.Vector3(8, 8, 12), 0.05);
        controls.target.lerp(new THREE.Vector3(0, 2, 0), 0.05);
      } else {
        camera.position.lerp(new THREE.Vector3(0, 14, 0.1), 0.05);
        controls.target.lerp(new THREE.Vector3(0, 2.5, 0), 0.05);
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('click', onClick);
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [cameraMode, sessions]);

  return (
    <div className="relative w-full h-[650px] rounded-[14px] overflow-hidden border border-[#dde2df] shadow-lg bg-[#121619]">
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* 3D Scene Top Badge */}
      <div className="absolute top-4 left-4 z-10 bg-black/60 backdrop-blur-md px-3.5 py-2 rounded-full border border-white/20 text-white flex items-center gap-2 shadow-md">
        <Sparkles className="text-[#a8694a]" size={16} />
        <span className="text-xs font-semibold tracking-wide">Interactive 3D Study Campus &amp; Desk</span>
      </div>

      {/* Selected Block Inspector Popup */}
      {selectedBlock && (
        <div className="absolute top-16 left-4 z-20 bg-white/95 dark:bg-[#1f292e] backdrop-blur-md border border-[#dde2df] rounded-[12px] p-4 max-w-sm w-full shadow-2xl animate-in fade-in slide-in-from-top-2 text-[#23272a] dark:text-[#e3e6e8]">
          <div className="flex justify-between items-start mb-2">
            <span className="text-xs font-semibold uppercase px-2.5 py-0.5 rounded-full bg-[#3c5a6e] text-white">
              {selectedBlock.day} · {selectedBlock.slotId}
            </span>
            <button type="button" onClick={() => setSelectedBlock(null)} className="text-xs font-bold text-gray-500 hover:text-black">✕</button>
          </div>
          <h4 className="font-['Outfit'] font-semibold text-sm mt-1">{selectedBlock.notes || selectedBlock.method}</h4>
          <p className="text-xs text-[#5c6468] dark:text-gray-300 mt-1">Duration: {selectedBlock.hours}h ({selectedBlock.timeLabel})</p>
          <div className="flex gap-2 mt-3 pt-3 border-t border-[#dde2df]">
            <button 
              type="button"
              onClick={() => {
                onToggleComplete(selectedBlock.id);
                setSelectedBlock(null);
              }}
              className="flex-1 py-1.5 bg-[#5f7c63] hover:bg-[#4a634e] text-white text-xs font-semibold rounded-[6px] transition-all cursor-pointer"
            >
              {selectedBlock.completed ? 'Mark Incomplete' : '✓ Mark Complete'}
            </button>
            <button 
              type="button"
              onClick={() => {
                onSelectSession(selectedBlock);
                setSelectedBlock(null);
              }}
              className="py-1.5 px-3 bg-[#3c5a6e] text-white text-xs font-semibold rounded-[6px] hover:bg-[#2a4152] transition-all cursor-pointer"
            >
              Edit
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Bottom HUD Control Dock */}
      <div className={`absolute bottom-4 left-1/2 -translate-x-1/2 z-20 transition-all duration-300 ${hudCollapsed ? 'translate-y-16 opacity-80 hover:opacity-100' : ''}`}>
        <div className="bg-white/90 dark:bg-[#1f292e]/90 backdrop-blur-md border border-[#dde2df] dark:border-gray-700 rounded-[12px] p-2 md:p-3 flex flex-wrap items-center gap-2 shadow-2xl text-xs">
          <button 
            type="button" 
            onClick={() => setHudCollapsed(!hudCollapsed)}
            className="px-2.5 py-1.5 bg-[#3c5a6e] text-white font-semibold rounded-[6px] hover:bg-[#2a4152] transition-all cursor-pointer"
          >
            {hudCollapsed ? '▴ Show 3D HUD' : '▾ Hide HUD'}
          </button>

          {!hudCollapsed && (
            <>
              <div className="h-4 w-[1px] bg-[#dde2df] dark:bg-gray-700 mx-1" />
              <div className="flex bg-[#f5f6f5] dark:bg-[#121619] p-0.5 rounded-[6px] border border-[#dde2df] dark:border-gray-700 gap-0.5">
                <button 
                  type="button" 
                  onClick={() => setCameraMode('desk')}
                  className={`px-3 py-1 rounded-[4px] font-semibold transition-all cursor-pointer ${cameraMode === 'desk' ? 'bg-[#3c5a6e] text-white shadow-xs' : 'text-[#5c6468] dark:text-gray-300'}`}
                >
                  Desk View
                </button>
                <button 
                  type="button" 
                  onClick={() => setCameraMode('room')}
                  className={`px-3 py-1 rounded-[4px] font-semibold transition-all cursor-pointer ${cameraMode === 'room' ? 'bg-[#3c5a6e] text-white shadow-xs' : 'text-[#5c6468] dark:text-gray-300'}`}
                >
                  Room Overview
                </button>
                <button 
                  type="button" 
                  onClick={() => setCameraMode('matrix')}
                  className={`px-3 py-1 rounded-[4px] font-semibold transition-all cursor-pointer ${cameraMode === 'matrix' ? 'bg-[#3c5a6e] text-white shadow-xs' : 'text-[#5c6468] dark:text-gray-300'}`}
                >
                  Top Matrix
                </button>
              </div>

              <div className="h-4 w-[1px] bg-[#dde2df] dark:bg-gray-700 mx-1" />
              <span className="font-medium text-[#4f6b53] dark:text-green-400 px-2">
                🔥 {studyStreak} Day Streak · Click 3D cubes to inspect or complete blocks
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
