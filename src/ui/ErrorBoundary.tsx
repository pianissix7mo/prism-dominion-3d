import React from 'react';
import { clearSave } from '../sim/storage';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || '未知渲染或逻辑异常',
    };
  }

  override render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'radial-gradient(circle at 50% 35%, #16203d 0%, #090d1a 75%)',
          color: '#eef2fb',
          padding: '24px',
          fontFamily: '"PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
        }}
      >
        <div
          style={{
            maxWidth: '460px',
            width: '100%',
            padding: '28px',
            borderRadius: '14px',
            background: 'rgba(13, 18, 34, 0.94)',
            border: '1px solid rgba(235, 198, 118, 0.4)',
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.65)',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '20px', fontWeight: 800, color: '#ffe49e', marginBottom: '10px' }}>
            棱镜圣坛遇到意外中断
          </div>
          <div style={{ fontSize: '13px', color: '#9eb0d4', lineHeight: 1.6, marginBottom: '20px' }}>
            渲染器或游戏状态发生异常：{this.state.message}
          </div>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                padding: '9px 18px',
                borderRadius: '8px',
                border: '1px solid rgba(235, 198, 118, 0.6)',
                background: 'linear-gradient(135deg, #c9973b, #e8be66)',
                color: '#121626',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              重新加载圣坛
            </button>
            <button
              type="button"
              onClick={() => {
                clearSave();
                window.location.reload();
              }}
              style={{
                padding: '9px 16px',
                borderRadius: '8px',
                border: '1px solid rgba(255, 110, 130, 0.45)',
                background: 'rgba(255, 92, 118, 0.14)',
                color: '#ff96a6',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              清空存档并重置
            </button>
          </div>
        </div>
      </div>
    );
  }
}
