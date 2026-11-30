import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';
import { Preset } from '@primeuix/themes/types';

export const FinancePreset: Preset = definePreset(Aura, {
  semantic: {
    primary: {
      50: '#ecfdf5',
      100: '#d1fae5',
      200: '#a7f3d0',
      300: '#6ee7b7',
      400: '#34d399',
      500: '#10b981',
      600: '#059669',
      700: '#047857',
      800: '#065f46',
      900: '#064e3b',
      950: '#022c22',
    },
    colorScheme: {
      light: {
        text: {
          mutedColor: '#6b655f',
        },
        focusRing: { width: '2px', style: 'solid', color: '{primary.700}', offset: '2px' },
        formField: {
          borderColor: '{surface.500}',
          hoverBorderColor: '{surface.600}',
          invalidBorderColor: '{rose.700}',
          placeholderColor: '{text.muted.color}',
          iconColor: '{surface.500}',
          focusRing: {
            width: '2px',
            style: 'solid',
            color: '{primary.700}',
            offset: '1px',
            shadow: 'none',
          },
        },
        surface: {
          0: '#ffffff',
          50: '#fafaf9',
          100: '#f5f5f4',
          200: '#e7e5e4',
          300: '#d6d3d1',
          400: '#a8a29e',
          500: '#78716c',
          600: '#57534e',
          700: '#44403c',
          800: '#292524',
          900: '#1c1917',
          950: '#0c0a09',
        },
      },
      dark: {
        focusRing: { width: '2px', style: 'solid', color: '{primary.400}', offset: '2px' },
        formField: {
          borderColor: '{surface.500}',
          hoverBorderColor: '{surface.400}',
          placeholderColor: '{surface.400}',
          focusRing: {
            width: '2px',
            style: 'solid',
            color: '{primary.400}',
            offset: '1px',
            shadow: 'none',
          },
        },
        surface: {
          0: '#ffffff',
          50: '#fafaf9',
          100: '#f5f5f4',
          200: '#e7e5e4',
          300: '#d6d3d1',
          400: '#a8a29e',
          500: '#78716c',
          600: '#57534e',
          700: '#44403c',
          800: '#292524',
          900: '#1c1917',
          950: '#0c0a09',
        },
      },
    },
  },
  components: {
    skeleton: {
      colorScheme: {
        dark: { root: { background: 'rgba(255, 255, 255, 0.12)' } },
      },
    },
    togglebutton: {
      colorScheme: {
        light: {
          root: { color: '{text.muted.color}' },
          icon: { color: '{text.muted.color}' },
        },
      },
    },
    button: {
      colorScheme: {
        dark: {
          outlined: {
            secondary: { color: '{surface.400}', borderColor: '{surface.600}' },
          },
          text: {
            secondary: { color: '{surface.400}' },
          },
        },
        light: {
          root: {
            primary: {
              focusRing: { color: '{primary.700}' },
              background: '{primary.700}',
              hoverBackground: '{primary.800}',
              activeBackground: '{primary.900}',
              borderColor: '{primary.700}',
              hoverBorderColor: '{primary.800}',
              activeBorderColor: '{primary.900}',
            },
            danger: {
              background: '{rose.700}',
              hoverBackground: '{rose.800}',
              activeBackground: '{rose.900}',
              borderColor: '{rose.700}',
              hoverBorderColor: '{rose.800}',
              activeBorderColor: '{rose.900}',
            },
          },
        },
      },
    },
    confirmdialog: {
      colorScheme: {
        light: { icon: { color: '{amber.700}' } },
        dark: { icon: { color: '{amber.400}' } },
      },
    },
    toast: {
      colorScheme: {
        light: {
          info: {
            background: '{blue.50}',
            color: '{blue.700}',
            closeButton: { focusRing: { color: '{blue.700}' } },
          },
          success: {
            background: '{green.50}',
            color: '{green.700}',
            closeButton: { focusRing: { color: '{green.700}' } },
          },
          warn: {
            background: '{yellow.50}',
            color: '{yellow.800}',
            closeButton: { focusRing: { color: '{yellow.800}' } },
          },
          error: {
            background: '{red.50}',
            color: '{red.700}',
            closeButton: { focusRing: { color: '{red.700}' } },
          },
        },
        dark: {
          info: { background: 'color-mix(in srgb, {blue.500} 16%, {surface.950})' },
          success: { background: 'color-mix(in srgb, {green.500} 16%, {surface.950})' },
          warn: { background: 'color-mix(in srgb, {yellow.500} 16%, {surface.950})' },
          error: { background: 'color-mix(in srgb, {red.500} 16%, {surface.950})' },
        },
      },
    },
  },
});
