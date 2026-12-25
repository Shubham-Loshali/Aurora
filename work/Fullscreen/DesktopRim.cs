using System;
using System.Windows;
using System.Windows.Media;
using System.Windows.Media.Imaging;

namespace Prism
{
    // Sample the same moving contour around all four sides. Only the narrow edge
    // tiles contain pixels; the centre of the desktop stays completely transparent.
    internal sealed class DesktopRim
    {
        private const int Angles = 384;
        private const double DepthStep = .5;
        private readonly Tile[] tiles = new Tile[4];
        private readonly double[] sine = new double[Angles], cosine = new double[Angles];
        private readonly double[] rippleSin = new double[Angles], rippleCos = new double[Angles];
        private readonly double[] bloom = new double[1024];
        private int[] shades;
        private int depths, lastWidth, lastHeight, lastBand;
        private double lastScale, lastSoftness = -1;
        private static double Clamp(double n) { return Math.Min(1,Math.Max(0,n)); }
        private static double Smooth(double n) { n=Clamp(n); return n*n*(3-2*n); }

        internal DesktopRim()
        {
            for(int i=0;i<Angles;i++) {
                double a=i*(2*Math.PI/Angles);
                sine[i]=Math.Sin(a); cosine[i]=Math.Cos(a);
                rippleSin[i]=Math.Sin(5*a); rippleCos[i]=Math.Cos(5*a);
            }
        }

        internal void Draw(DrawingContext dc,double width,double height,Color[] palette,
                           double thickness,double softness,double phase,double beat,double opacity)
        {
            if(width<8 || height<8 || opacity<=0) return;
            // Geometry and colour change smoothly along the edge. Use a bounded texture
            // size, keep sub-pixel depth in the shading table, and reuse the allocations.
            double scale=Math.Min(.8,Math.Min(1500/width,940/height));
            int w=Math.Max(4,(int)Math.Ceiling(width*scale)),h=Math.Max(4,(int)Math.Ceiling(height*scale));
            double density=Math.Max(.65,Math.Min(1.7,height/714));
            int band=Math.Max(1,Math.Min(Math.Min(w,h)/2-1,(int)Math.Ceiling((20+thickness*.58+softness*.64)*density*scale)));
            if(w!=lastWidth || h!=lastHeight || band!=lastBand || lastScale!=scale*density) {
                lastWidth=w; lastHeight=h; lastBand=band; lastScale=scale*density;
                depths=2+(int)Math.Ceiling(band/(lastScale*DepthStep));
                shades=new int[Angles*depths];
                tiles[0]=new Tile(0,0,w,band,w,h,depths,lastScale);
                tiles[1]=new Tile(0,h-band,w,band,w,h,depths,lastScale);
                tiles[2]=new Tile(0,band,band,h-2*band,w,h,depths,lastScale);
                tiles[3]=new Tile(w-band,band,band,h-2*band,w,h,depths,lastScale);
            }
            if(lastSoftness!=softness) {
                lastSoftness=softness;
                for(int i=0;i<bloom.Length;i++) {
                    double d=i*DepthStep;
                    bloom[i]=.43*Math.Exp(-d/(1.7+.041*softness))+
                             (.10+.0016*softness)*Math.Exp(-d/(5+.17*softness));
                }
            }
            Shade(palette,thickness,phase,beat,opacity);
            foreach(var tile in tiles) tile.Draw(dc,shades,width/w,height/h);
        }

        private void Shade(Color[] palette,double thickness,double phase,double beat,double opacity)
        {
            double c=Math.Cos(phase-.86),s=Math.Sin(phase-.86);
            double cs=Math.Cos(phase*1.19+.94),ss=Math.Sin(phase*1.19+.94);
            double r=Math.Sin(1.8*phase),q=Math.Cos(1.8*phase);
            for(int a=0;a<Angles;a++) {
                double distance=cosine[a]*c-sine[a]*s;
                double sweep=Smooth((distance+.12)/.67);
                double shoulder=Smooth((cosine[a]*cs-sine[a]*ss+.05)/.81);
                double strength=Math.Max(sweep,.27*shoulder);
                double wave=.5+.5*(rippleSin[a]*q+rippleCos[a]*r);
                double rim=thickness*(.075+strength*(.08+.18*wave+.34*beat));
                double hue=.5+.5*Math.Sin(.46*phase+.72*Math.Sin(a*(2*Math.PI/Angles)-.27*phase)+.54*distance);
                double slot=hue*(palette.Length-1);
                int k=Math.Min((int)slot,palette.Length-2);
                double t=Smooth(slot-k);
                Color from=palette[k],to=palette[k+1];
                int red=(int)(from.R+(to.R-from.R)*t),green=(int)(from.G+(to.G-from.G)*t),blue=(int)(from.B+(to.B-from.B)*t);
                double light=opacity*(.09+.91*strength)*(.88+.12*wave+.33*beat);
                for(int i=0;i<depths;i++) {
                    double depth=i*DepthStep;
                    double core=1-Smooth((depth-rim+.8)/2);
                    int falloff=Math.Min(bloom.Length-1,Math.Max(0,(int)((depth-rim*.67)/DepthStep)));
                    double fade=1-Smooth((i/(double)(depths-1)-.76)/.24);
                    int alpha=(int)(255*Clamp(light*(.56*core+bloom[falloff])*fade));
                    shades[a*depths+i]=(alpha<<24)|((red*alpha/255)<<16)|((green*alpha/255)<<8)|(blue*alpha/255);
                }
            }
        }

        private sealed class Tile
        {
            private readonly Int32Rect area;
            private readonly int x,y;
            private readonly WriteableBitmap image;
            private readonly int[] pixels, indices;
            internal Tile(int x,int y,int w,int h,int screenW,int screenH,int depths,double scale)
            {
                this.x=x; this.y=y;
                area=new Int32Rect(0,0,w,h);
                image=new WriteableBitmap(w,h,96,96,PixelFormats.Pbgra32,null);
                pixels=new int[w*h]; indices=new int[pixels.Length];
                for(int j=0;j<h;j++) for(int i=0;i<w;i++) {
                    double px=x+i+.5,py=y+j+.5;
                    double angle=Math.Atan2(.5-py/screenH,px/screenW-.5);
                    int bucket=((int)Math.Round(angle*(Angles/(2*Math.PI)))+Angles)%Angles;
                    double depth=Math.Min(Math.Min(px,screenW-px),Math.Min(py,screenH-py))/scale;
                    indices[j*w+i]=bucket*depths+Math.Min(depths-1,(int)Math.Round(depth/DepthStep));
                }
            }
            internal void Draw(DrawingContext dc,int[] shades,double sx,double sy)
            {
                for(int i=0;i<pixels.Length;i++) pixels[i]=shades[indices[i]];
                image.WritePixels(area,pixels,area.Width*4,0);
                dc.DrawImage(image,new Rect(x*sx,y*sy,area.Width*sx,area.Height*sy));
            }
        }
    }
}
