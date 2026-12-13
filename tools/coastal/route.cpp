// Shared-edge priority flood and road travel from Highlands spill.cpp and travel.cpp.
// The town entry sill is a hard lower bound. Interpolating ground cannot open a wall.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <limits>
#include <vector>
using namespace std;
using S=int16_t;
constexpr S NA=-32768, X=32767;
extern "C" int pool(int h,int w,const S*g,const S*f,const S*o,const uint8_t*seed,const uint8_t*road,S*out){
  const int W=w*5,H=h*5,N=W*H;
  auto parent=[&](int p){return (p/W/5)*w+p%W/5;};
  vector<S> z(N,NA),head(N,X);
  vector<vector<int>> buckets(501);
  for(int row=0;row<H;row++)for(int col=0;col<W;col++){
    int p=row*W+col,i=parent(p);
    if(g[i]==NA)continue;
    int dx=col%5-2,dy=row%5-2,x=i%w+(dx<0?-1:1),y=i/w+(dy<0?-1:1);
    int a=(x>=0&&x<w)?x:i%w,b=(y>=0&&y<h)?y:i/w;
    auto at=[&](int r,int c){int j=r*w+c;return g[j]==NA||f[j]==X||abs(f[j]-f[i])>10 ?g[i]:g[j];};
    int A=abs(dx),B=abs(dy);
    z[p]=round(((5-A)*(5-B)*g[i]+A*(5-B)*at(i/w,a)+B*(5-A)*at(b,i%w)+A*B*at(b,a))/25.);
    if(seed[i] && f[i]<=0&&z[p]<=0) {
      head[p]=max(f[i],z[p]); if(head[p]<-300)return -1;
      buckets[head[p]+300].push_back(p);
    }
  }
  auto neighbors=[&](int p,auto visit){
    if(p%W)visit(p-1);if(p%W<W-1)visit(p+1);if(p>=W)visit(p-W);if(p<N-W)visit(p+W);
  };
  for(int level=-300;level<=200;level++){
    auto& q=buckets[level+300];
    for(size_t j=0;j<q.size();++j){
      int p=q[j]; if(head[p]!=level)continue;
      neighbors(p,[&](int a){
        if(z[a]==NA||head[a]<=level)return;
        int v=max(level,(int)max(z[a],f[parent(a)]));
        if(v<=200&&v<head[a]){head[a]=v;buckets[v+300].push_back(a);}
      });
    }
    vector<int>().swap(q);
  }
  // Eighth seconds per edge, matching Highlands. Time scaling stays in model.cjs.
  array<vector<int>,9> queue;int pending=0;vector<int> time(N,numeric_limits<int>::max());
  auto relax=[&](int i,int t){if(time[i]>t){time[i]=t;queue[t%9].push_back(i);pending++;}};
  for(int p=0;p<N;p++)if(head[p]<=0&&seed[parent(p)])relax(p,0);
  for(int t=0;pending;t++){
    auto&q=queue[t%9];
    for(int p:q){
      pending--;if(time[p]!=t)continue;
      int half=road[parent(p)]?1:4;
      neighbors(p,[&](int a){
        if(head[a]>=head[p]&&head[a]!=X)relax(a,t+half+(road[parent(a)]?1:4));
      });
    }q.clear();
  }
  for(int i=0;i<w*h;i++){
    int best=-1;
    for(int y=0;y<5;y++)for(int x=0;x<5;x++){
      int p=(i/w*5+y)*W+i%w*5+x;
      if(z[p]!=NA&&(best<0||head[p]<head[best]||(head[p]==head[best]&&z[p]<z[best])))best=p;
    }
    S*r=out+4*i;r[0]=NA;r[1]=r[2]=r[3]=X;if(best<0)continue;
    r[0]=z[best];r[1]=head[best];r[2]=o[i]==f[i]?r[1]:o[i];
    if(r[1]!=X){if(time[best]>=8*32767)return -2;r[3]=(time[best]+7)/8;}
  }return 0;
}
