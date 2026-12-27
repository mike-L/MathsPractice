// Trains a small digit CNN on MNIST plus pictures from make_training.mjs, and writes int8 weights for the web app.
// Output 10 means "not one digit". usage: train <mnist dir> <out.js> <epochs> <extra pictures...>
#include <dispatch/dispatch.h>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <numeric>
#include <random>
#include <string>
#include <vector>
using namespace std;
typedef vector<float> V;
const int A=12,B=24,F=B*16,H=96,NT=8,C=11;
const int SZ[8]={A*25,A,B*A*25,B,H*F,H,C*H,C};
struct Net{ V t[8]; Net(){for(int i=0;i<8;i++)t[i].assign(SZ[i],0);} };
struct Scratch{ float x[784],c1[A*576],p1[A*144],c2[B*64],p2[F],h[H],o[C]; int i1[A*144],i2[F]; bool keep[H];
  float gc1[A*576],gp1[A*144],gc2[B*64],gp2[F],gh[H]; };
static void conv(const float*in,int ic,int n,const float*w,const float*b,float*out,int oc){
  int m=n-4; for(int o=0;o<oc;o++){ float*O=out+o*m*m; fill(O,O+m*m,b[o]);
    for(int i=0;i<ic;i++)for(int k=0;k<25;k++){ float v=w[(o*ic+i)*25+k]; const float*I=in+i*n*n+(k/5)*n+k%5;
      for(int y=0;y<m;y++){float*q=O+y*m;const float*r=I+y*n;for(int x=0;x<m;x++)q[x]+=v*r[x];}}}}
static void convBack(const float*in,int ic,int n,const float*w,const float*g,int oc,float*gw,float*gb,float*gin){
  int m=n-4; for(int o=0;o<oc;o++){ const float*G=g+o*m*m; float s=0; for(int j=0;j<m*m;j++)s+=G[j]; gb[o]+=s;
    for(int i=0;i<ic;i++)for(int k=0;k<25;k++){ int off=i*n*n+(k/5)*n+k%5; float v=w[(o*ic+i)*25+k],a=0;
      for(int y=0;y<m;y++){const float*q=G+y*m;const float*r=in+off+y*n;for(int x=0;x<m;x++)a+=q[x]*r[x];
        if(gin){float*z=gin+off+y*n;for(int x=0;x<m;x++)z[x]+=v*q[x];}}
      gw[(o*ic+i)*25+k]+=a;}}}
static void pool(float*c,int ch,int n,float*p,int*idx){int m=n/2;for(int k=0;k<ch;k++)for(int y=0;y<m;y++)for(int x=0;x<m;x++){
  int b=-1;float v=-1;for(int d=0;d<4;d++){int j=k*n*n+(2*y+d/2)*n+2*x+d%2;float u=c[j]>0?c[j]:0;if(u>v){v=u;b=j;}}
  p[(k*m+y)*m+x]=v;idx[(k*m+y)*m+x]=b;}}
static void forward(const Net&n,Scratch&s,mt19937*r){
  conv(s.x,1,28,n.t[0].data(),n.t[1].data(),s.c1,A);pool(s.c1,A,24,s.p1,s.i1);
  conv(s.p1,A,12,n.t[2].data(),n.t[3].data(),s.c2,B);pool(s.c2,B,8,s.p2,s.i2);
  for(int i=0;i<H;i++){float a=n.t[5][i];const float*w=&n.t[4][i*F];for(int j=0;j<F;j++)a+=w[j]*s.p2[j];
    s.keep[i]=a>0;if(r){ if((*r)()%10<3)s.keep[i]=false; else a/=0.7f; } s.h[i]=s.keep[i]?a:0;}
  float mx=-1e9;for(int i=0;i<C;i++){float a=n.t[7][i];for(int j=0;j<H;j++)a+=n.t[6][i*H+j]*s.h[j];s.o[i]=a;mx=max(mx,a);}
  float z=0;for(float&v:s.o){v=exp(v-mx);z+=v;}for(float&v:s.o)v/=z;}
static void backward(const Net&n,Scratch&s,int y,Net&g){
  memset(s.gh,0,sizeof s.gh);memset(s.gp2,0,sizeof s.gp2);memset(s.gc2,0,sizeof s.gc2);memset(s.gp1,0,sizeof s.gp1);memset(s.gc1,0,sizeof s.gc1);
  for(int i=0;i<C;i++){float d=s.o[i]-(i==y?0.945f:0)-0.005f;g.t[7][i]+=d;for(int j=0;j<H;j++){g.t[6][i*H+j]+=d*s.h[j];s.gh[j]+=d*n.t[6][i*H+j];}}
  for(int i=0;i<H;i++)if(s.keep[i]){float d=s.gh[i]/0.7f;g.t[5][i]+=d;for(int j=0;j<F;j++){g.t[4][i*F+j]+=d*s.p2[j];s.gp2[j]+=d*n.t[4][i*F+j];}}
  for(int j=0;j<F;j++)if(s.p2[j]>0)s.gc2[s.i2[j]]+=s.gp2[j];
  convBack(s.p1,A,12,n.t[2].data(),s.gc2,B,g.t[2].data(),g.t[3].data(),s.gp1);
  for(int j=0;j<A*144;j++)if(s.p1[j]>0)s.gc1[s.i1[j]]+=s.gp1[j];
  convBack(s.x,1,28,n.t[0].data(),s.gc1,A,g.t[0].data(),g.t[1].data(),nullptr);}
static V load(string p,int skip){FILE*f=fopen(p.c_str(),"rb");if(!f){perror(p.c_str());exit(1);}fseek(f,0,SEEK_END);long n=ftell(f)-skip;
  fseek(f,skip,SEEK_SET);vector<unsigned char>b(n);if(fread(b.data(),1,n,f)!=(size_t)n)exit(1);fclose(f);return V(b.begin(),b.end());}
static void augment(const float*in,float*out,mt19937&r){
  auto u=[&](float a,float b){return uniform_real_distribution<float>(a,b)(r);};
  float t=u(-.26,.26),sx=u(.85,1.18),sy=u(.85,1.18),sh=u(-.2,.2),dx=u(-2,2),dy=u(-2,2),gain=u(.8,2.2),c=cos(t),s=sin(t);
  float wa=u(0,1.2),wp=u(0,6.28),wb=u(0,1.2),wq=u(0,6.28);
  for(int y=0;y<28;y++)for(int x=0;x<28;x++){float X=(x-13.5f-dx)*sx,Y=(y-13.5f-dy)*sy;X+=sh*Y;
    float a=c*X-s*Y+13.5f+wa*sin(Y*.25f+wp),b=s*X+c*Y+13.5f+wb*sin(X*.25f+wq);int ix=floor(a),iy=floor(b);float fx=a-ix,fy=b-iy,v=0;
    for(int d=0;d<4;d++){int px=ix+d%2,py=iy+d/2;if(px>=0&&py>=0&&px<28&&py<28)v+=in[py*28+px]*(d%2?fx:1-fx)*(d/2?fy:1-fy);}
    out[y*28+x]=min(1.f,v*gain);}}
static float accuracy(const Net&n,const float*X,const float*Y,int N){vector<int>ok(NT);int*k=ok.data();const Net*np=&n;
  dispatch_apply(NT,DISPATCH_APPLY_AUTO,^(size_t t){Scratch*s=new Scratch;int c=0;for(int i=t;i<N;i+=NT){memcpy(s->x,X+i*784,sizeof s->x);forward(*np,*s,nullptr);
    c+=max_element(s->o,s->o+C)-s->o==(int)Y[i];}k[t]=c;delete s;});return 100.f*accumulate(ok.begin(),ok.end(),0)/N;}
int main(int c,char**v){string d=string(v[1])+"/";int E=atoi(v[3]);
  V X=load(d+"train-images-idx3-ubyte",16),Y=load(d+"train-labels-idx1-ubyte",8),TX=load(d+"t10k-images-idx3-ubyte",16),TY=load(d+"t10k-labels-idx1-ubyte",8);
  for(float&x:X)x/=255;for(float&x:TX)x/=255; const int BS=128,HOLD=2000;
  V VX(X.begin()+55000*784,X.end()),VY(Y.begin()+55000,Y.end()),EX,EY; X.resize(55000*784);Y.resize(55000);
  for(int a=4;a<c;a++){V e=load(v[a],0);int n=e.size()/785;for(int i=0;i<n;i++){bool h=i>=n-HOLD;V&x=h?EX:X;for(int k=0;k<784;k++)x.push_back(e[i*785+k]/255);(h?EY:Y).push_back(e[i*785+784]);}}
  const int N=Y.size();printf("%d training pictures\n",N);
  mt19937 rng(7);Net n,m,q;for(int i=0;i<8;i+=2){float fan=i==0?25:i==2?A*25:i==4?F:H;normal_distribution<float>g(0,sqrt(2/fan));for(float&w:n.t[i])w=g(rng);}
  vector<Net>gs(NT);vector<Scratch>ss(NT);vector<mt19937>rs;for(int i=0;i<NT;i++)rs.emplace_back(100+i);
  vector<int>ord(N);iota(ord.begin(),ord.end(),0);int step=0,total=E*(N/BS);auto t0=chrono::steady_clock::now();
  for(int e=0;e<E;e++){shuffle(ord.begin(),ord.end(),rng);
    for(int b=0;b+BS<=N;b+=BS){Net*G=gs.data();Scratch*S=ss.data();mt19937*R=rs.data();const int*O=ord.data()+b;const float*XP=X.data(),*YP=Y.data();const Net*np=&n;
      dispatch_apply(NT,DISPATCH_APPLY_AUTO,^(size_t t){for(auto&z:G[t].t)fill(z.begin(),z.end(),0);
        for(int i=t;i<BS;i+=NT){augment(XP+O[i]*784,S[t].x,R[t]);forward(*np,S[t],&R[t]);backward(*np,S[t],(int)YP[O[i]],G[t]);}});
      step++;float lr=0.002f*0.5f*(1+cos(M_PI*step/total))+1e-6f,c1=1-pow(.9,step),c2=1-pow(.999,step);
      for(int k=0;k<8;k++)for(int j=0;j<SZ[k];j++){float g=0;for(int t=0;t<NT;t++)g+=G[t].t[k][j];g/=BS;
        float&a=m.t[k][j],&z=q.t[k][j];a=.9f*a+.1f*g;z=.999f*z+.001f*g*g;n.t[k][j]-=lr*(a/c1)/(sqrt(z/c2)+1e-8f);}}
    printf("epoch %d mnist %.2f%% made-up %.2f%% %.0fs\n",e+1,accuracy(n,VX.data(),VY.data(),5000),accuracy(n,EX.data(),EY.data(),EY.size()),chrono::duration<float>(chrono::steady_clock::now()-t0).count());fflush(stdout);}
  printf("float test %.2f%%\n",accuracy(n,TX.data(),TY.data(),10000));
  string raw,sc;for(int k=0;k<8;k++){float mx=0;for(float w:n.t[k])mx=max(mx,fabs(w));float s=mx/127;char buf[32];snprintf(buf,32,"%.9g, ",s);sc+=buf;
    for(float&w:n.t[k]){int i=lround(w/s);raw+=(char)i;w=i*s;}}
  printf("int8 test %.2f%%\n",accuracy(n,TX.data(),TY.data(),10000));
  const char*T="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";string o;while(raw.size()%3)raw+='\0';
  for(size_t i=0;i<raw.size();i+=3){unsigned a=(unsigned char)raw[i]<<16|(unsigned char)raw[i+1]<<8|(unsigned char)raw[i+2];for(int s=18;s>=0;s-=6)o+=T[a>>s&63];}
  FILE*f=fopen(v[2],"w");fprintf(f,"// Generated by Tools/train.cpp. Do not edit.\nexport const scales = [%s];\nexport const base64 = \"%s\";\n",sc.substr(0,sc.size()-2).c_str(),o.c_str());fclose(f);}
