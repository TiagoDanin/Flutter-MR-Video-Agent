#!/usr/bin/env bash
set -euo pipefail

output="${1:-build/demo_video/music.m4a}"
duration="${2:-36}"

chord="mod(floor(t/2),4)"
step="mod(floor(t/0.125),4)"

pick() {
  echo "if(lt($1,1),$2,if(lt($1,2),$3,if(lt($1,3),$4,$5)))"
}

bass_frequency=$(pick "$chord" 130.81 98 110 87.31)

arp_c=$(pick "$step" 523.25 659.25 783.99 1046.5)
arp_g=$(pick "$step" 493.88 587.33 783.99 987.77)
arp_a=$(pick "$step" 523.25 659.25 880 1046.5)
arp_f=$(pick "$step" 523.25 698.46 880 1046.5)
arp_frequency=$(pick "$chord" "$arp_c" "$arp_g" "$arp_a" "$arp_f")

pad_root=$(pick "$chord" 261.63 246.94 220 220)
pad_third=$(pick "$chord" 329.63 293.66 261.63 261.63)
pad_fifth=$(pick "$chord" 392 392 329.63 349.23)

kick="0.9*exp(-9*mod(t,0.5))*sin(2*PI*(55*mod(t,0.5)+6*(1-exp(-35*mod(t,0.5)))))"
clap="0.7*(random(0)*2-1)*exp(-16*mod(t+0.5,1))"
hat="0.5*(random(0)*2-1)*exp(-45*mod(t+0.25,0.5))"
bass="0.5*exp(-5*mod(t,0.25))*(sin(2*PI*($bass_frequency)*t)+0.3*sin(4*PI*($bass_frequency)*t))"
arp="0.32*exp(-13*mod(t,0.125))*(sin(2*PI*($arp_frequency)*t)+0.25*sin(4*PI*($arp_frequency)*t))"
pad="0.07*(sin(2*PI*($pad_root)*t)+sin(2*PI*($pad_third)*t)+sin(2*PI*($pad_fifth)*t))"

mkdir -p "$(dirname "$output")"

ffmpeg -v error -y -filter_complex "
aevalsrc='$kick':s=44100:d=$duration[kick];
aevalsrc='$clap':s=44100:d=$duration,highpass=f=1200,lowpass=f=6000[clap];
aevalsrc='$hat':s=44100:d=$duration,highpass=f=6000,volume=0.35[hat];
aevalsrc='$bass':s=44100:d=$duration,lowpass=f=900[bass];
aevalsrc='$arp':s=44100:d=$duration,aecho=0.8:0.6:190|380:0.35|0.2[arp];
aevalsrc='$pad':s=44100:d=$duration,lowpass=f=1800[pad];
[kick][clap][hat][bass][arp][pad]amix=inputs=6:normalize=0,acompressor=threshold=0.25:ratio=3,volume=0.9,afade=t=in:d=0.6,afade=t=out:st=$(awk "BEGIN{printf \"%.2f\", $duration-2.2}"):d=2.2,aformat=channel_layouts=stereo
" -ar 44100 -c:a aac -b:a 160k "$output"
